# Coding standards

Read during review, by the code-review skill and by Copilot. These are judgement calls; mechanical rules are lint rules in `.oxlintrc.json`.

## Review scope

Ideaverse HQ is a single-user tool that reads the maintainer's own Obsidian vault on their machine.

- **Realistic inputs.** Flag bugs that a real vault triggers: notes, links, frontmatter and filenames that Obsidian and the vault's own skills write. Decline findings that need a contrived input (escaped wikilink syntax, impossible dates, tens of thousands of notes), with the reason "not a realistic vault input".
- **Untrusted content.** Vault files arrive from sync and other tools. Nothing read from a note may execute code or reach a shell.
