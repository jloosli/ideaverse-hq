# Coding standards

Read during review, by the code-review skill and by Copilot. These are judgement calls; mechanical rules are lint rules in `.oxlintrc.json`.

## Review scope

Ideaverse HQ is a single-user tool that reads the maintainer's own Obsidian vault on their machine.

- **Realistic inputs.** Flag bugs that a real vault triggers: notes, links, frontmatter and filenames that Obsidian and the vault's own skills write. Decline findings that need a contrived input (escaped wikilink syntax, impossible dates, tens of thousands of notes), with the reason "not a realistic vault input".
- **Untrusted content.** Vault files arrive from sync and other tools. Nothing read from a note may execute code or reach a shell. One exception: a skill's `metadata.hq` block in its `SKILL.md` sets the prompt and `allowedTools` for its runs. Those reach `claude` as arguments, never through a shell, and a run starts only when the user clicks it or at a schedule the user installed on their own Mac. Don't flag a skill's own tool list as untrusted input.
- **Local requests.** Listening only on loopback doesn't stop a web page from sending the server a request. A route that writes to the vault or starts a process refuses requests from another site. A request from another site must not be able to crash the server either: parse request lines and messages without letting a throw escape a handler.
- **Files the server rewrites.** Rewriting a local file keeps its permissions and, when it is a symlink, updates the target rather than replacing the link. Any copy it writes beside it is on Vite's `fs.deny` list.
- **Child processes.** A process the server starts ends when the server does, along with what it starts: signal its process group, and don't treat the leader's exit as the end of the group. None starts once shutdown has begun.
