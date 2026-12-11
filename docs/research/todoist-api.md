# Todoist API facts for HQ and the processor

What the Todoist API v1 offers for reading tasks by filter, auth, rate limits, and creating Inbox tasks from Python 3.9's standard library. Checked against the official docs and the official Python SDK on 2026-12-11.

API v1 replaces both REST API v2 and Sync API v9. Base URL: `https://api.todoist.com/api/v1`. Paths are lowercase only; mixed case returns 404. [1]

## Reading tasks by filter query

**Endpoint.** `GET /api/v1/tasks/filter?query=...` [2]

- `query` (required): any Todoist filter query, 1 to 1024 characters. Example from the spec: `today | overdue`. [2]
- One query per call. The comma operator (several lists in one filter) is not supported. Run one call per list. [2]
- `lang` (optional): language the query is written in, if not English. [2]
- The old `filter` parameter on `GET /tasks` was removed in v1. This endpoint replaces it. [1]

**Query syntax.** Per the Help Center filter article [3]:

- `p1` is the top priority in the app. The API reports it as `priority: 4`. The scale is inverted: API `4` = app p1, API `1` = app p4. [4]
- `#Inbox` matches the Inbox project. `#` is the project prefix.
- Label queries now use `%` (`%agent`). `@agent` still works, including in saved filters.
- `|` is OR, `&` is AND, `!` is NOT, parentheses group. Escape special characters or spaces in names with `\`.

So `p1 | today | overdue`, `#Inbox` and `@agent` (or `%agent`) are all valid queries.

**Paging.** Cursor-based. [5]

- Response is `{"results": [...], "next_cursor": "..." | null}`.
- `limit` defaults to 50, max 200. Over 200 returns a 400 error.
- Pass `next_cursor` back as `cursor` with the same `query` and `limit`. Stop when `next_cursor` is `null`.
- Cursors are short-lived. Don't store them.
- Data can change while paging, so a task can appear twice or be skipped. Deduplicate by `id`.

**Fields on each task** (the `ItemSyncView` schema) [2]:

| Need | Field | Notes |
|---|---|---|
| Task id | `id` | Opaque string. |
| Title | `content` | Markdown allowed. |
| Description | `description` | Present on every task. |
| Project | `project_id` | **Id only. No project name.** |
| Labels | `labels` | List of label names, not ids. |
| Priority | `priority` | 1 to 4; 4 is app p1. |
| Due | `due` | Object or `null`. Fields: `date` (`YYYY-MM-DD` or a datetime), `timezone`, `string` (human text, e.g. "every day"), `lang`, `is_recurring`. [6] |
| Created time | `added_at` | Datetime, or `null` if unknown. |
| Updated time | `updated_at` | Datetime, or `null`. |
| Other | `section_id`, `parent_id`, `deadline`, `duration`, `checked`, `is_deleted`, `completed_at`, `child_order`, `day_order`, `responsible_uid`, `added_by_uid`, `user_id` | |

**Project name.** Not returned with tasks. Fetch projects once and map `project_id` to `name`: `GET /api/v1/projects` (paginated the same way) or `GET /api/v1/projects/{id}`. Each project has `name` and `inbox_project` (true for the Inbox). [2]

**Link to the task.** Not returned. The v1 migration guide removed the old `url` field and gives the format [1]:

- Web: `https://app.todoist.com/app/task/<id>`
- The official SDK builds `https://app.todoist.com/app/task/<slug>-<id>`, where the slug is the content lowercased and dashed. The bare-id form is enough. [7]
- Mobile app: `todoist://task?id=<id>`. [8]

## Auth

- Send `Authorization: Bearer <token>` on every request. [9]
- A personal API token comes from Todoist Settings > Integrations > Developer (`https://app.todoist.com/app/settings/integrations`). [9]
- OAuth is only needed to act for other users. Not needed here. [9]

## Rate limits and request limits

From the Request limits page [10]:

- Sync endpoint: per user, 1000 partial (incremental) sync requests and 100 full sync requests per 15 minutes. Up to 100 commands can go in one `/sync` request and count as one request.
- POST body: 1 MiB max. Headers: 65 KiB max.
- Standard requests time out after 15 seconds of processing.
- The docs give no separate numeric limit for the REST-style endpoints (`/tasks/filter`, `/tasks`). The spec lists `429 Rate limit exceeded` and `503 Rate limiter temporarily unavailable` responses. [2]
- Error bodies may carry `error_extra.retry_after` (seconds to wait). It can appear on 429 and on other errors. [11]

At a few calls per run, HQ and the processor are far below any of these.

## Creating an Inbox task

Two ways. Both put the task in the Inbox when no `project_id` is given. [2][12]

### Option 1: `POST /api/v1/tasks` (simple, not retry-safe)

JSON body. Relevant fields [2]:

- `content` (required)
- `description`
- `labels`: list of label names. `@name` words in `content` are also added as labels and removed from the content.
- `due_string`: natural language, e.g. `"tomorrow at 9am"`. Optional `due_lang`.
- Omit `project_id` for the Inbox.

Returns the created task (same fields as above).

**Not safe to retry.** The API ignores `X-Request-Id` and has no idempotency or request-id header. [13] If a POST times out after the server created the task, a retry makes a duplicate. The official Python SDK still sends `X-Request-Id`, but the server ignores it. [7][13]

### Option 2: `POST /api/v1/sync` with an `item_add` command (retry-safe)

Each Sync command carries a client-made `uuid`. Todoist will not run a command whose `uuid` matches an earlier successful command. A retry with the same `uuid` returns `"ok"` and creates nothing new. [11]

- UUIDs are remembered for at least 14 days.
- The match is on `uuid` alone, per user. Use a new `uuid` for each new task.
- Failed commands are not recorded, so a retry runs again. Don't retry a command that failed with a 400.
- The response has `sync_status` keyed by `uuid` and `temp_id_mapping` from your `temp_id` to the real task id. On a skipped retry, `temp_id_mapping` still gives the real id.
- A 200 response can still hold a failed command. Check `sync_status[uuid] == "ok"`.

`item_add` args [12]: `content`, `description`, `labels` (list of names), `due` as an object (`{"string": "tomorrow"}`, the `string` is parsed like `due_string`) [6], `project_id` (omit for Inbox), `priority`, and more.

The request is form-encoded with a `commands` field holding a JSON array. [11]

### Standard-library sketch (Python 3.9)

Built from the documented request formats above. Not run against the live API.

```python
import json, urllib.parse, urllib.request, uuid

API = "https://api.todoist.com/api/v1"

def _call(token, path, query=None, form=None):
    url = API + path + ("?" + urllib.parse.urlencode(query) if query else "")
    data = urllib.parse.urlencode(form).encode() if form else None
    req = urllib.request.Request(url, data=data,
                                 headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def filter_tasks(token, query):
    tasks, cursor = {}, None
    while True:
        params = {"query": query, "limit": 200}
        if cursor:
            params["cursor"] = cursor
        page = _call(token, "/tasks/filter", query=params)
        for t in page["results"]:
            tasks[t["id"]] = t          # dedupe across pages
        cursor = page["next_cursor"]
        if not cursor:
            return list(tasks.values())

def add_inbox_task(token, content, description, label, due_string, cmd_uuid=None):
    # Keep cmd_uuid and pass the same value on every retry of this one task.
    cmd_uuid = cmd_uuid or str(uuid.uuid4())
    temp_id = str(uuid.uuid4())
    cmd = {"type": "item_add", "uuid": cmd_uuid, "temp_id": temp_id,
           "args": {"content": content, "description": description,
                    "labels": [label], "due": {"string": due_string}}}
    resp = _call(token, "/sync", form={"commands": json.dumps([cmd])})
    status = resp["sync_status"][cmd_uuid]
    if status != "ok":
        raise RuntimeError(status)
    return resp["temp_id_mapping"].get(temp_id)   # real task id
```

For retries: make `cmd_uuid` once per task, before the first attempt, and reuse it. On `HTTPError` 429 or 5xx, wait (`retry_after` if present) and resend the same command. On a 400 in `sync_status`, stop.

## Sources

1. Migrating from v9 (task URLs, removed `filter` param, lowercase paths): https://developer.todoist.com/api/v1/migrating-from-v9.md
2. OpenAPI spec (`/api/v1/tasks/filter`, `/api/v1/tasks`, `ItemSyncView`, project schemas, 429/503 responses): https://developer.todoist.com/openapi.json
3. Help Center, Introduction to filters: https://todoist.com/help/articles/introduction-to-filters-V98wIH
4. Sync: Tasks, `priority` note ("p1 will return 4 in the API"): https://developer.todoist.com/api/v1/sync/tasks.md
5. Pagination: https://developer.todoist.com/api/v1/pagination.md
6. Due dates: https://developer.todoist.com/api/v1/due-dates.md
7. Official Python SDK source, `todoist_api_python/_core/endpoints.py` (`get_task_url`), `_core/http_headers.py`, `models.py`: https://github.com/Doist/todoist-api-python
8. URL schemes: https://developer.todoist.com/api/v1/url-schemes.md
9. Authorization: https://developer.todoist.com/api/v1/authorization.md
10. Request limits: https://developer.todoist.com/api/v1/request-limits.md
11. Sync overview (command UUID, `sync_status`, `temp_id_mapping`, error fields, form-encoded `commands`): https://developer.todoist.com/api/v1/sync/overview.md
12. Sync: Tasks, "Add a task" (`item_add` args, Inbox default): https://developer.todoist.com/api/v1/sync/tasks.md
13. Introduction, "Request IDs" (`X-Request-Id` ignored, no request-id header): https://developer.todoist.com/api/v1/introduction.md
