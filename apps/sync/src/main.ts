/**
 * makola-sync: the Local Operations Server's sync agent (ADR-133).
 *
 *   node src/main.ts pair <code>   pair with the code from the online Admin (Devices → Shop server)
 *   node src/main.ts init          first start: pull everything, then become the site
 *   node src/main.ts run           synchronize until stopped (the service runs this)
 *   node src/main.ts once          one round, then exit (for checks and tests)
 *   node src/main.ts status        what is waiting, as JSON
 *
 * Logs are one JSON object per line, without names, phone numbers or emails.
 */
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { initialise, round, runLoop, type Log } from "./agent.ts";
import { httpCloud, pairSite } from "./cloud.ts";
import { ConfigError, readConfig } from "./config.ts";
import { filesAfterRound, newFilesKey } from "./files.ts";
import { pgSite } from "./site.ts";

const version = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string })
  .version;

const log: Log = (event, fields = {}) => {
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), event, ...fields })}\n`);
};

async function main(argv: readonly string[]): Promise<number> {
  const command = argv[0] ?? "run";
  const config = readConfig(process.env, version);
  const readToken = () => readFileSync(config.tokenFile, "utf8").trim();

  if (command === "pair") {
    const code = argv[1];
    if (!code) throw new ConfigError("usage: pair <code>");
    const token = await pairSite(config.cloudUrl, config.cloudKey, code);
    writeFileSync(config.tokenFile, `${token}\n`, { mode: 0o600 });
    chmodSync(config.tokenFile, 0o600);
    log("sync.paired");
    return 0;
  }

  const cloud = httpCloud(config.cloudUrl, config.cloudKey, readToken);
  const site = pgSite(config.siteDatabaseUrl);
  try {
    if (command === "init") {
      await initialise(cloud, site, version, log);
      return 0;
    }
    if (command === "once") {
      log("sync.round", { ...(await round(cloud, site)) });
      return 0;
    }
    if (command === "status") {
      process.stdout.write(`${JSON.stringify(await site.status())}\n`);
      return 0;
    }
    if (command === "run") {
      const status = await site.status();
      if (!status.siteId) throw new ConfigError("run init first: this database is not a site yet");
      await cloud.hello(version).catch((error: unknown) => log("sync.hello_failed", { message: String(error) }));
      const controller = new AbortController();
      for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => controller.abort());
      log("sync.started", { version });
      const afterRound = filesAfterRound(site, {
        log,
        ...(config.picturesDir
          ? { pictures: { cloudUrl: config.cloudUrl, folder: config.picturesDir, missing: new Set<string>() } }
          : {}),
        ...(config.siteUrl && config.siteKey
          ? {
              send: {
                cloudUrl: config.cloudUrl,
                cloudKey: config.cloudKey,
                token: readToken,
                siteUrl: config.siteUrl,
                siteKey: config.siteKey,
                filesKey: await newFilesKey(site),
              },
            }
          : {}),
      });
      await runLoop(cloud, site, { idleMs: config.idleMs, log, signal: controller.signal, afterRound });
      log("sync.stopped");
      return 0;
    }
    throw new ConfigError(`unknown command ${command}`);
  } finally {
    await site.close();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    log(error instanceof ConfigError ? "sync.config_error" : "sync.failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  },
);
