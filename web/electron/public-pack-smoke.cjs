const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { _electron: electron } = require("playwright");

const expectedElectronVersion = require("electron/package.json").version;
const expectedApplicationVersion = require("../package.json").version;

const projectRoot = path.resolve(__dirname, "..", "..");
const unpackedDir = path.join(projectRoot, "artifacts", "ci-public-pack", "win-unpacked");
const executable = path.join(unpackedDir, "ChronoChina.exe");
const asarFile = path.join(unpackedDir, "resources", "app.asar");
const workingDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "ChronoChina Public Pack Smoke "));

async function main() {
  assert.equal(fs.existsSync(executable), true, `missing packaged executable: ${executable}`);
  assert.equal(fs.existsSync(asarFile), true, `missing packaged asar archive: ${asarFile}`);

  const application = await electron.launch({
    executablePath: executable,
    cwd: workingDirectory,
    env: { ...process.env, CHRONOCHINA_PACKAGED_SMOKE: "1" },
    timeout: 60_000,
  });

  let logDirectory;
  try {
    const page = await application.firstWindow({ timeout: 60_000 });
    assert.equal(
      await application.evaluate(() => process.versions.electron),
      expectedElectronVersion,
    );
    assert.equal(
      await application.evaluate(({ app }) => app.getVersion()),
      expectedApplicationVersion,
    );

    const requests = [];
    const pageErrors = [];
    page.on("request", (request) => requests.push(request.url()));
    page.on("pageerror", (error) => pageErrors.push(String(error)));

    await page.getByTestId("map").waitFor({ state: "visible", timeout: 60_000 });
    await page.locator(".maplibregl-canvas").waitFor({ state: "visible", timeout: 30_000 });

    assert.equal(new URL(page.url()).protocol, "chronochina:");
    assert.equal(
      requests.some((url) => /^https?:/.test(url)),
      false,
      `public packaged app must not make HTTP(S) requests: ${requests.filter((u) => /^https?:/.test(u)).join(", ")}`,
    );
    assert.deepEqual(pageErrors, []);

    logDirectory = await application.evaluate(({ app }) => app.getPath("logs"));
  } finally {
    await application.close();
  }

  const logFile = path.join(logDirectory, "main.log");
  assert.equal(fs.existsSync(logFile), true, "packaged application must create a support log");
  const log = fs.readFileSync(logFile, "utf8");
  assert.match(log, /application_start/);
  assert.ok(
    log.includes(`application_start ${expectedApplicationVersion}\n`),
    "expected application version must appear in the startup log",
  );
  if (process.env.USERPROFILE) {
    assert.equal(
      log.includes(process.env.USERPROFILE),
      false,
      "support log must redact USERPROFILE paths",
    );
  }
  assert.doesNotMatch(log, /[A-Za-z]:\\Users\\/i);

  fs.rmSync(workingDirectory, { recursive: true, force: true });
  process.stdout.write(
    `${JSON.stringify({
      status: "PASS",
      electron_version: expectedElectronVersion,
      application_version: expectedApplicationVersion,
      protocol: "chronochina:",
      external_http_requests: 0,
      support_log: "PASS",
    }, null, 2)}\n`,
  );
}

main().catch((error) => {
  fs.rmSync(workingDirectory, { recursive: true, force: true });
  console.error(error);
  process.exitCode = 1;
});
