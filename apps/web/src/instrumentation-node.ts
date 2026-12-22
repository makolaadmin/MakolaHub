import { EnvError, readServerEnv } from "@makola/config";

// A misconfigured environment stops the server with a readable list of problems
// instead of starting half-configured.
try {
  readServerEnv();
} catch (error) {
  if (error instanceof EnvError) {
    console.error(
      `\n${error.message}\n\nSee docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §4. Copy .env.example to .env.local at the repository root.\n`,
    );
    process.exit(1);
  }
  throw error;
}
