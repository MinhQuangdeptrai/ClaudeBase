# Models, effort and commands

## Discovery

The pickers read effective Claude Code settings through the [TypeScript SDK](https://code.claude.com/docs/en/agent-sdk/typescript). The SDK may read Windows policy through the registry. Its local settings resolver omits the administrator's optional policy helper, so the running CLI has the final say.

The catalog resolves configured aliases from the model environment overrides and shows a gateway model's exact identifier separately from its optional display label. If no exact identifier is known yet, the native alias remains available. Setting a model passes that choice to Claude Code. Leaving the model unset allows Claude Code to choose. An identifier in the picker does not guarantee provider availability or access. Restrictions in Claude Code still apply.

Before the first turn the command picker combines common [Claude Code commands](https://code.claude.com/docs/en/commands) with a preview of directly installed personal and workspace skills. The preview reads up to 4 KiB of each candidate for simple name, description and visibility fields. It considers at most 512 entries per directory, skips symbolic links and never executes a skill. Nested skills, plugins, complex YAML, policy restrictions and dynamically loaded commands may differ from this preview. See [skill discovery](https://code.claude.com/docs/en/skills).

The submitted turn's SDK initialization adds resolved models, available effort levels, slash commands, aliases and descriptions. Native init events also supply terminal-only hints and the model in use. Subsequent command-change events update the list. The main process keeps only display fields in memory for the 12 most recently updated projects. Authentication data and complete settings are excluded from the response. Interactive operations use the native console.

## Effort and Ultracode

Opening Effort before the first turn can start a short-lived CLI metadata check in the trusted project. It uses bare mode, an empty input stream, no tools, strict MCP configuration and no session persistence. It submits no user prompt. Concurrent checks share one process per project. Normal turn initialization replaces the cached model information. The slider intersects the CLI's reported levels with any explicit capability list and applies available effort caps. Default omits the override. Unknown or locked choices do not produce a slider. The live provider may still apply a lower value. Use `/effort status` to inspect the current value. See [model configuration](https://code.claude.com/docs/en/model-config).

Ultracode is an independent Claude Code setting. It allows Claude Code to coordinate dynamic workflows on substantive tasks, which can consume significantly more tokens and time. It requires enabled workflows and model support for xhigh. The application passes the requested setting to the CLI on the submitted turn. Claude Code controls whether a workflow actually runs. See [dynamic workflows](https://code.claude.com/docs/en/workflows).

## Checks

- On this Windows installation, the offline preview resolved four configured gateway IDs and listed 137 command and skill entries, including 26 console shortcuts. One local measurement took about 100 ms cold and 10 ms on each of two repeat calls.
- The isolated no-prompt test used CLI 2.1.355 with a disposable configuration and a non-listening loopback API address. Its initialization returned five model rows with effort metadata and 44 commands. It acknowledged the settings payload with Ultracode requested and high effort selected. No user message was sent. This verifies the control path only. Actual gateway support and dynamic workflow execution were not tested.
- Fixture tests cover local scope, command visibility, gateway labels, exact IDs, redaction, command updates and project separation.

Run the catalog suite including the isolated native check from PowerShell after installing dependencies.

```powershell
$env:CLAUDEBASE_NATIVE_TEST = '1'
node --import tsx --test tests/catalog.test.ts
Remove-Item Env:CLAUDEBASE_NATIVE_TEST
```
