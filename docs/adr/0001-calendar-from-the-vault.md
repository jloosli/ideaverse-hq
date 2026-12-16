# HQ reads today's calendar from a file a skill writes

The Today screen lists the calendar events still to come. HQ gets them from a file in the vault that the `meeting-prep` skill rewrites each time it runs. HQ does not read Outlook itself. Reading Outlook through Microsoft Graph would need an Azure app registration and a sign-in that the work tenant may block, and many tenants also block published ICS links. The skills already read the calendar through the Microsoft 365 connector, so writing it to a file costs nothing extra and keeps HQ read-only over the vault.

## Consequences

The list is only as fresh as the last `meeting-prep` run. An event added after that run doesn't show until the next one. The file's format is part of the vault's `AIOS/Maps/hq-contract.md`.
