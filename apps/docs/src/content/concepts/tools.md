# Built-in tools

Shikumi gives the model ten built-in tools. Press **Ctrl+T** to expand result previews in the terminal. Use `/tools` to see the registered tools, including those from MCP servers.

## Tool reference

| Tool | What it does | Mode |
| --- | --- | --- |
| `read_file` | Read up to 50,000 characters of a UTF-8 file | Both |
| `list_directory` | List folders first, then files | Both |
| `search_files` | Match file names or content, up to 50 results | Both |
| `git_status` | Show the branch and working tree status | Both |
| `git_diff` | Show unstaged or staged changes | Both |
| `git_log` | List recent commits | Both |
| `get_current_time` | Report the current time | Both |
| `web_search` | Fetch public URLs or try DuckDuckGo instant answers | Both |
| `write_file` | Create or replace a file and create missing parent directories | AGENT |
| `run_command` | Execute a program with arguments and a timeout | AGENT |

## Permissions

The interactive terminal starts in **PLAN**. The model sees only the eight read-only tools. Press **Tab** to enter **AGENT**. Writes, commands and external tools ask for approval unless you already granted it for that tool and mode.

| Key | Decision at an approval prompt |
| --- | --- |
| `y` | Allow this call |
| `n` | Deny this call |
| `a` | Remember approval for this tool and mode until the app exits |
| `Tab` | Switch modes and allow the pending call |
| `Esc` twice | Stop the entire run |

**Headless runs** use AGENT mode. Built-in commands and file writes can run without confirmation. External MCP calls that require approval are denied. Use the TUI if you want to review each operation.

## Workspace boundaries

The built-in filesystem tools check resolved paths against the workspace root. Git and shell commands start in that directory and run with your operating system permissions. A working directory alone does not isolate a command.

## Search limits

File search skips hidden entries, symlinks and `node_modules`. It skips content scanning for files over 200,000 bytes. For a web lookup, supply a full public URL when possible. A query may return no instant answer, and pages that require JavaScript can yield little text.

[Create a tool](#/docs/creating-tools) or [connect an MCP server](#/docs/using-mcp).
