# herdr

The opt-in pack for projects whose agents run under Herdr Core (`hc`), the program that keeps agent sessions alive in persistent terminals on one or several machines. A project without Herdr does not install it.

Domain **`dev-`** - one skill, `dev-coordinate-agents`: route a change to the agent that owns it, launch or continue that agent in the right checkout, confirm it received the task, and track it to a verified result.

**Depends on `core`**: the skill hands off to `dev-deliver`, `dev-deliver-next` and `dev-handoff`, and reads core's profile key `handoff_dir` for where its checkpoint is saved. Install `core` alongside it.

## What it needs on the machine

- `hc` on the path. Without it the skill reports that and stops.
- `herdr-app`, only for visible tabs and spaces.

Commands are not listed here or in the skill: the installed version describes its own with `hc --skill` and `herdr-app --skill`.

## What the project decides

- **Where a checkpoint is saved**: profile `handoff_dir`, by default an ignored scratch folder of the checkout.
- **What an SSH connection must satisfy**: the project's own host-security rule, such as a required key exchange. The skill checks a new machine against it and adds no requirement of its own.
