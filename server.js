#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { spawn } from "child_process";
import { resolve, join } from "path";
import { existsSync, readFileSync } from "fs";

class WarpMagentoServer {
  constructor() {
    this.server = new Server(
      {
        name: "warp-magento-server",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      },
    );

    this.setupToolHandlers();
  }

  setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: "warp_list_environments",
            description:
              "List all Warp project environments and their status (returns structured JSON)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description:
                    "Path to the project directory containing the warp script",
                },
              },
              required: ["project_path"],
            },
          },
          {
            name: "warp_start_project",
            description: "Start a Warp project environment (warp start)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
              },
              required: ["project_path"],
            },
          },
          {
            name: "warp_stop_project",
            description: "Stop a Warp project environment (warp stop)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
              },
              required: ["project_path"],
            },
          },
          {
            name: "warp_db_query",
            description: "Run a SQL query in the Warp project database",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
                query: {
                  type: "string",
                  description: "SQL query to execute",
                },
                database: {
                  type: "string",
                  description:
                    "Database name (optional, defaults to warp_db as configured in the project)",
                  default: "warp_db",
                },
              },
              required: ["project_path", "query"],
            },
          },
          {
            name: "warp_php_script",
            description:
              "Run a PHP script inside the php container (warp docker exec php)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
                script_path: {
                  type: "string",
                  description:
                    "Path to the PHP script relative to project root",
                },
                args: {
                  type: "array",
                  description: "Additional arguments to pass to the script",
                  items: {
                    type: "string",
                  },
                  default: [],
                },
              },
              required: ["project_path", "script_path"],
            },
          },
          {
            name: "warp_magento_cli",
            description:
              "Run bin/magento command inside the container (warp magento)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
                command: {
                  type: "string",
                  description:
                    "Magento CLI command (without 'bin/magento' prefix)",
                },
                args: {
                  type: "array",
                  description: "Additional arguments for the command",
                  items: {
                    type: "string",
                  },
                  default: [],
                },
              },
              required: ["project_path", "command"],
            },
          },
          {
            name: "warp_run_unit_tests",
            description:
              "Run unit tests using PHPUnit inside the php container",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
                config_file: {
                  type: "string",
                  description:
                    "PHPUnit configuration file (auto-detects phpunit.xml.dist or phpunit.xml)",
                  default: "",
                },
                test_path: {
                  type: "string",
                  description:
                    "Optional path to specific test file or directory",
                  default: "",
                },
                extra_args: {
                  type: "array",
                  description: "Additional PHPUnit arguments",
                  items: {
                    type: "string",
                  },
                  default: [],
                },
              },
              required: ["project_path"],
            },
          },
          {
            name: "warp_composer",
            description:
              "Run Composer commands inside the php container (warp composer)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
                command: {
                  type: "string",
                  description:
                    "Composer command to execute (e.g., 'install', 'update', 'require symfony/console')",
                },
              },
              required: ["project_path", "command"],
            },
          },
          {
            name: "warp_init_project",
            description:
              "Initialize a Warp project environment (warp init --no-interaction)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description:
                    "Path to the project directory containing the warp script",
                },
              },
              required: ["project_path"],
            },
          },
          {
            name: "warp_info",
            description:
              "Show configured values and useful information for all services in the project (warp info)",
            inputSchema: {
              type: "object",
              properties: {
                project_path: {
                  type: "string",
                  description: "Path to the project directory",
                },
              },
              required: ["project_path"],
            },
          },
        ],
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      switch (request.params.name) {
        case "warp_list_environments":
          return await this.listEnvironments(request.params.arguments);
        case "warp_start_project":
          return await this.startProject(request.params.arguments);
        case "warp_stop_project":
          return await this.stopProject(request.params.arguments);
        case "warp_db_query":
          return await this.runDbQuery(request.params.arguments);
        case "warp_php_script":
          return await this.runPhpScript(request.params.arguments);
        case "warp_magento_cli":
          return await this.runMagentoCli(request.params.arguments);
        case "warp_run_unit_tests":
          return await this.runUnitTests(request.params.arguments);
        case "warp_composer":
          return await this.runComposer(request.params.arguments);
        case "warp_init_project":
          return await this.initProject(request.params.arguments);
        case "warp_info":
          return await this.getInfo(request.params.arguments);
        default:
          throw new Error(`Unknown tool: ${request.params.name}`);
      }
    });
  }

  /**
   * Read DATABASE_* variables from the project's .env file.
   */
  readProjectEnv(absoluteProjectPath) {
    const envFile = join(absoluteProjectPath, ".env");
    if (!existsSync(envFile)) {
      throw new Error(`No .env file found in: ${absoluteProjectPath}`);
    }
    const env = {};
    const lines = readFileSync(envFile, "utf8").split("\n");
    for (const line of lines) {
      const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (match) env[match[1]] = match[2].trim();
    }
    return env;
  }

  /**
   * Find the docker-compose file used by Warp Engine in the project directory.
   */
  findDockerComposeFile(absoluteProjectPath) {
    const candidates = [
      "docker-compose-warp.yml",
      "docker-compose.yml",
      "docker-compose.yaml",
    ];
    for (const name of candidates) {
      const p = join(absoluteProjectPath, name);
      if (existsSync(p)) return p;
    }
    throw new Error(
      `No docker-compose file found in: ${absoluteProjectPath}`,
    );
  }

  /**
   * Resolve and validate a project path, returning the absolute path and
   * the path to the ./warp script inside that directory.
   */
  resolveProjectPath(project_path) {
    if (!project_path) {
      throw new Error("project_path is required");
    }
    const absoluteProjectPath = resolve(project_path.replace(/\/+$/, ""));
    if (!existsSync(absoluteProjectPath)) {
      throw new Error(
        `Project directory does not exist: ${absoluteProjectPath}`,
      );
    }
    const warpScript = join(absoluteProjectPath, "warp");
    if (!existsSync(warpScript)) {
      throw new Error(
        `Warp script not found in project directory: ${warpScript}\nMake sure the project has been set up with the Warp engine.`,
      );
    }
    return { absoluteProjectPath, warpScript };
  }

  async listEnvironments(args) {
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(args.project_path);

    try {
      // Run both `warp ps` and `warp info` in parallel for full picture
      const [psResult, infoResult] = await Promise.all([
        this.executeCommand("bash", [warpScript, "ps"], absoluteProjectPath),
        this.executeCommand("bash", [warpScript, "info"], absoluteProjectPath),
      ]);

      const cleanAnsi = (str) => str.replace(/\x1b\[[0-9;]*m/g, "");
      const isRunning =
        psResult.code === 0 &&
        !psResult.stdout.includes("not running") &&
        !psResult.stderr.includes("not running");

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                project_path: absoluteProjectPath,
                running: isRunning,
                status: cleanAnsi(psResult.stdout || psResult.stderr),
                info: cleanAnsi(infoResult.stdout || infoResult.stderr),
              },
              null,
              2,
            ),
          },
        ],
        isError: false,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: false,
                project_path: absoluteProjectPath,
                error: error.message,
              },
              null,
              2,
            ),
          },
        ],
        isError: true,
      };
    }
  }

  async startProject(args) {
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(args.project_path);
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["start"],
      "Starting Warp project environment",
    );
  }

  async stopProject(args) {
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(args.project_path);
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["stop"],
      "Stopping Warp project environment",
    );
  }

  async runDbQuery(args) {
    const { project_path, query } = args;
    const { absoluteProjectPath } = this.resolveProjectPath(project_path);

    const env = this.readProjectEnv(absoluteProjectPath);
    const rootPassword = env.DATABASE_ROOT_PASSWORD;
    const dbName = args.database || env.DATABASE_NAME || "warp_db";
    const composeFile = this.findDockerComposeFile(absoluteProjectPath);

    if (!rootPassword) {
      throw new Error("DATABASE_ROOT_PASSWORD not found in project .env");
    }

    // Use docker-compose exec -T directly — warp mysql connect requires a TTY
    // and cannot accept queries via stdin in non-interactive mode.
    try {
      const result = await this.executeCommand(
        "docker-compose",
        [
          "-f", composeFile,
          "exec", "-T", "mysql",
          "bash", "-c",
          `mysql -uroot -p${rootPassword} ${dbName} -e "${query.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`,
        ],
        absoluteProjectPath,
      );

      const isSuccess = result.code === 0;
      return {
        content: [
          {
            type: "text",
            text: `Database query ${isSuccess ? "completed successfully" : "failed"}!\n\nDatabase: ${dbName}\nQuery: ${query}\nWorking directory: ${absoluteProjectPath}\nExit Code: ${result.code}\n\nOutput:\n${result.stdout || "(no output)"}\n\nErrors:\n${result.stderr || "(no errors)"}`,
          },
        ],
        isError: !isSuccess,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Failed to execute database query:\n\nDatabase: ${dbName}\nQuery: ${query}\nWorking directory: ${absoluteProjectPath}\nError: ${error.message}`,
          },
        ],
        isError: true,
      };
    }
  }

  async runPhpScript(args) {
    const { project_path, script_path, args: scriptArgs = [] } = args;
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(project_path);

    // warp docker exec -T php php <script> [args...]
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["docker", "exec", "-T", "php", "php", script_path, ...scriptArgs],
      `Running PHP script: ${script_path}`,
    );
  }

  async runMagentoCli(args) {
    const { project_path, command, args: commandArgs = [] } = args;
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(project_path);

    // warp magento -T <command> [args...]
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["magento", "-T", command, ...commandArgs],
      `Running Magento CLI: bin/magento ${command}`,
    );
  }

  async runUnitTests(args) {
    const {
      project_path,
      config_file = "",
      test_path = "",
      extra_args = [],
    } = args;
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(project_path);

    let actualConfigFile = config_file;
    if (!actualConfigFile) {
      const phpunitDistPath = join(absoluteProjectPath, "phpunit.xml.dist");
      const phpunitPath = join(absoluteProjectPath, "phpunit.xml");

      if (existsSync(phpunitDistPath)) {
        actualConfigFile = "phpunit.xml.dist";
      } else if (existsSync(phpunitPath)) {
        actualConfigFile = "phpunit.xml";
      } else {
        throw new Error(
          "No PHPUnit configuration file found (phpunit.xml.dist or phpunit.xml)",
        );
      }
    }

    // warp docker exec -T php vendor/phpunit/phpunit/phpunit -c <config> [test_path] [extra_args]
    const phpunitArgs = [
      "docker",
      "exec",
      "-T",
      "php",
      "vendor/phpunit/phpunit/phpunit",
      "-c",
      actualConfigFile,
    ];

    if (test_path && test_path.trim() !== "") {
      phpunitArgs.push(test_path);
    }
    phpunitArgs.push(...extra_args);

    const debugInfo = `
Debug Information:
- Project Path: ${absoluteProjectPath}
- Config File Used: ${actualConfigFile}
- Test Path: ${test_path || "(all tests)"}
- Extra Args: ${extra_args.length > 0 ? extra_args.join(" ") : "(none)"}
- Full Command: bash warp ${phpunitArgs.join(" ")}
`;

    try {
      const result = await this.executeCommand(
        "bash",
        [warpScript, ...phpunitArgs],
        absoluteProjectPath,
      );
      const isSuccess = result.code === 0;
      return {
        content: [
          {
            type: "text",
            text: `Running PHPUnit tests with config: ${actualConfigFile} ${isSuccess ? "completed successfully" : "failed"}!\n${debugInfo}\nExit Code: ${result.code}\n\nOutput:\n${result.stdout || "(no output)"}\n\nErrors:\n${result.stderr || "(no errors)"}`,
          },
        ],
        isError: !isSuccess,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Failed to execute PHPUnit tests:\n${debugInfo}\nError: ${error.message}\n\nOutput:\n${error.stdout || "(no output)"}\n\nErrors:\n${error.stderr || "(no errors)"}`,
          },
        ],
        isError: true,
      };
    }
  }

  async runComposer(args) {
    const { project_path, command } = args;
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(project_path);

    if (!command) {
      throw new Error("command is required");
    }

    // warp composer -T <command parts...>
    const commandParts = command.trim().split(/\s+/);
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["composer", "-T", ...commandParts],
      `Running Composer: composer ${command}`,
    );
  }

  async initProject(args) {
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(args.project_path);
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["init", "--no-interaction"],
      "Initializing Warp project",
    );
  }

  async getInfo(args) {
    const { absoluteProjectPath, warpScript } =
      this.resolveProjectPath(args.project_path);
    return await this.executeWarpCommand(
      absoluteProjectPath,
      warpScript,
      ["info"],
      "Getting Warp project info",
    );
  }

  async executeWarpCommand(
    absoluteProjectPath,
    warpScript,
    warpArgs,
    description,
  ) {
    try {
      const result = await this.executeCommand(
        "bash",
        [warpScript, ...warpArgs],
        absoluteProjectPath,
      );

      const commandStr = `./warp ${warpArgs.join(" ")}`;
      const isSuccess = result.code === 0;
      const cleanAnsi = (str) => str.replace(/\x1b\[[0-9;]*m/g, "");

      return {
        content: [
          {
            type: "text",
            text: `${description} ${isSuccess ? "completed successfully" : "failed"}!\n\nCommand: ${commandStr}\nWorking directory: ${absoluteProjectPath}\nExit Code: ${result.code}\n\nOutput:\n${cleanAnsi(result.stdout) || "(no output)"}\n\nErrors:\n${cleanAnsi(result.stderr) || "(no errors)"}`,
          },
        ],
        isError: !isSuccess,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Failed to execute command:\n\nCommand: ./warp ${warpArgs.join(" ")}\nWorking directory: ${absoluteProjectPath}\nError: ${error.message}\n\nOutput:\n${error.stdout || "(no output)"}\n\nErrors:\n${error.stderr || "(no errors)"}`,
          },
        ],
        isError: true,
      };
    }
  }

  executeCommand(command, args = [], cwd = process.cwd()) {
    return new Promise((resolve, reject) => {
      const childProcess = spawn(command, args, {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";

      childProcess.stdout.on("data", (data) => {
        stdout += data.toString();
      });

      childProcess.stderr.on("data", (data) => {
        stderr += data.toString();
      });

      childProcess.on("close", (code) => {
        resolve({ stdout, stderr, code });
      });

      childProcess.on("error", (error) => {
        const enhancedError = new Error(
          `Failed to spawn command: ${error.message}`,
        );
        enhancedError.stdout = stdout;
        enhancedError.stderr = stderr;
        reject(enhancedError);
      });
    });
  }

  executeCommandWithStdin(command, args = [], cwd = process.cwd(), input = "") {
    return new Promise((resolve, reject) => {
      const childProcess = spawn(command, args, {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";

      childProcess.stdout.on("data", (data) => {
        stdout += data.toString();
      });

      childProcess.stderr.on("data", (data) => {
        stderr += data.toString();
      });

      childProcess.on("close", (code) => {
        resolve({ stdout, stderr, code });
      });

      childProcess.on("error", (error) => {
        const enhancedError = new Error(
          `Failed to spawn command: ${error.message}`,
        );
        enhancedError.stdout = stdout;
        enhancedError.stderr = stderr;
        reject(enhancedError);
      });

      childProcess.stdin.write(input);
      childProcess.stdin.end();
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Warp Magento MCP server running on stdio");
  }
}

const server = new WarpMagentoServer();
server.run().catch(console.error);
