"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const readline = require("node:readline/promises");

const SITE = path.resolve(process.env.HE_SITE_ROOT || "C:\\Game\\hidden-epic-site");
const GAME = path.resolve(process.env.HE_GAME_ROOT || "C:\\Game\\pokerogue-hidden-epic");
const EXCLUDES = path.resolve(process.env.HE_PRIVATE_EXCLUDES || path.join(path.dirname(SITE), "hidden-epic-private-excludes.txt"));
const NO_PUBLISH = process.argv.includes("--no-publish");
const DATA_ONLY = process.argv.includes("--data-only");
const COMMIT_MESSAGE = "Sync Website Game Data";
const SCRIPT_ORDER = [
  "export-dex.cjs",
  "export-locales.cjs",
  "export-combat.cjs",
  "export-reference.cjs",
  "export-growth.cjs",
  "finalize-public-data.cjs",
  ...(!DATA_ONLY ? ["export-items.cjs", "export-cards.cjs", "export-mystery.cjs", "export-media.cjs"] : []),
  "export-english-locales.cjs",
];
let rl;
let stagedWorktree;
let tempRoot;

function askInterface() {
  if (!rl) rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl;
}

function inside(parent, candidate) {
  const rel = path.relative(parent, candidate);
  return rel === "" || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep));
}

function requireFile(file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error("필요한 파일을 찾지 못했습니다: " + file);
}

function run(command, args, { cwd = SITE, capture = false, env = process.env } = {}) {
  const ret = spawnSync(command, args, {
    cwd, env,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
    shell: false,
  });
  if (ret.error) throw ret.error;
  if (ret.status !== 0) {
    const details = capture && ret.stderr ? "\n" + ret.stderr.trim() : "";
    throw new Error(command + " 실행 실패 (종료 코드 " + ret.status + "): " + args.join(" ") + details);
  }
  return capture ? ret.stdout : "";
}

function gitAt(cwd, args, capture = false) {
  return run("git", ["-C", cwd, ...args], { cwd, capture });
}

function gitText(cwd, args) {
  return gitAt(cwd, args, true).trim();
}

function normalize(value) {
  return value.normalize("NFKC").toLowerCase();
}

function normalizeCompact(value) {
  return normalize(value).replace(/[\s_\-]+/gu, "");
}

function splitZ(value) {
  return value.split("\0").filter(Boolean);
}

function listChanges(cwd) {
  const tracked = splitZ(gitAt(cwd, ["diff", "--name-only", "--no-renames", "-z", "HEAD", "--"], true));
  const added = splitZ(gitAt(cwd, ["ls-files", "--others", "--exclude-standard", "-z"], true));
  return [...new Set([...tracked, ...added])].sort();
}

function insistClean() {
  if (gitText(SITE, ["status", "--porcelain", "--untracked-files=normal"])) {
    throw new Error("사이트 저장소에 미커밋 변경 사항이 있습니다. 먼저 기존 변경을 확인해 주세요. 자동 갱신은 덮어쓰지 않습니다.");
  }
}

async function readPrivateTerms() {
  if (inside(SITE, EXCLUDES)) throw new Error("비공개 제외 목록은 사이트 저장소 밖에 보관해야 합니다.");
  if (!fs.existsSync(EXCLUDES)) {
    if (process.env.HE_PRIVATE_EXCLUDES) throw new Error("지정한 제외 목록 파일이 없습니다: " + EXCLUDES);
    if (!process.stdin.isTTY) throw new Error("비공개 제외 목록이 없습니다: " + EXCLUDES);
    fs.writeFileSync(EXCLUDES, "", { flag: "wx", encoding: "utf8" });
    console.log("\n최초 1회: 비공개 콘텐츠의 한글명·영문 ID·관련 파일명/숫자 ID를 한 줄에 하나씩 적어 주세요.");
    console.log("목록은 사이트 저장소 밖에 저장되며 Git에 추가되지 않습니다.");
    console.log("파일: " + EXCLUDES);
    if (process.platform === "win32") spawnSync("notepad.exe", [EXCLUDES], { stdio: "ignore", windowsHide: false });
    await askInterface().question("제외 목록을 UTF-8로 저장한 뒤 Enter를 누르세요: ");
  }
  const bytes = fs.readFileSync(EXCLUDES);
  if (bytes.includes(0)) throw new Error("제외 목록을 UTF-8 텍스트 파일로 저장해 주세요.");
  const terms = bytes.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!terms.length) throw new Error("비공개 제외 목록이 비어 있습니다. 목록을 작성하고 다시 실행해 주세요.");
  if (terms.some(term => term.includes("\uFFFD"))) throw new Error("제외 목록의 문자 인코딩이 올바르지 않습니다. UTF-8로 저장해 주세요.");
  return terms;
}

function buildArgs(script) {
  if (script === "finalize-public-data.cjs") return [GAME, path.join(SITE, "assets")];
  if (script === "export-english-locales.cjs") return [path.join(GAME, "locales", "en"), path.join(GAME, "locales", "ko")];
  if (script === "export-locales.cjs") return [path.join(GAME, "locales", "ko")];
  if (script === "export-dex.cjs") {
    const speciesPaths = ["src/data/balance/pokemon-species.ts", "src/data/pokemon-species.ts"];
    const eggsPaths = ["src/data/balance/egg-moves.ts", "src/data/egg-moves.ts"];
    const species = speciesPaths.map(s => path.join(GAME, s)).find(fs.existsSync);
    const eggs = eggsPaths.map(s => path.join(GAME, s)).find(fs.existsSync);
    if (!species || !eggs) throw new Error("도감 원본 species/egg-moves 파일을 찾지 못했습니다.");
    if (species === path.join(GAME, speciesPaths[0]) && eggs === path.join(GAME, eggsPaths[0])) return [GAME];
    return [species, eggs];
  }
  return [GAME];
}

const TEXT_EXT = new Set([".js", ".mjs", ".cjs", ".json", ".html", ".htm", ".css", ".csv", ".tsv", ".txt", ".md", ".xml", ".svg", ".yaml", ".yml", ".webmanifest", ".map"]);

function inspectChanges(stage, changes, terms) {
  const needles = terms.map(term => [normalize(term), normalizeCompact(term)]);
  const hit = value => {
    const full = normalize(value);
    const compact = normalizeCompact(value);
    return needles.some(([a, b]) => full.includes(a) || (b.length >= 3 && compact.includes(b)));
  };
  let unsafe = 0;
  const deletes = [];
  const writes = [];
  for (const rel of changes) {
    const file = path.resolve(stage, rel);
    const dest = path.resolve(SITE, rel);
    if (!rel.startsWith("assets/") || !inside(stage, file) || !inside(SITE, dest)) {
      throw new Error("자동 추출 범위(assets/) 밖의 변경이 감지되었습니다. 원본 사이트를 변경하지 않습니다.");
    }
    if (!fs.existsSync(file)) {
      if (!fs.existsSync(dest)) throw new Error("삭제 대상 확인 실패: " + rel);
      if (!fs.lstatSync(dest).isFile()) throw new Error("삭제 대상이 일반 파일이 아닙니다: " + rel);
      deletes.push(rel);
      continue;
    }
    if (!fs.lstatSync(file).isFile()) throw new Error("일반 파일이 아닌 출력물이 감지되었습니다.");
    let blocked = hit(rel);
    if (!blocked && TEXT_EXT.has(path.extname(file).toLowerCase())) {
      const raw = fs.readFileSync(file, "utf8");
      const decodedEscapes = raw.replace(/\\u([0-9a-f]{4})/gi, (_, s) => String.fromCharCode(parseInt(s, 16)));
      blocked = hit(raw) || hit(decodedEscapes);
    }
    if (blocked) unsafe++;
    writes.push(rel);
  }
  if (unsafe) throw new Error("변경 파일 " + unsafe + "개에서 비공개 제외 목록과 일치하는 항목을 발견했습니다. 원본 사이트를 변경하거나 업로드하지 않았습니다.");
  return { writes, deletes };
}

function applyChanges(stage, writes, deletes) {
  for (const rel of writes) {
    const source = path.resolve(stage, rel);
    const dest = path.resolve(SITE, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest);
  }
  for (const rel of deletes) fs.unlinkSync(path.resolve(SITE, rel));
}

async function main() {
  console.log("=== Hidden Epic 사이트 자동 갱신 ===");
  console.log("사이트: " + SITE);
  console.log("게임:   " + GAME);
  if (!fs.existsSync(SITE) || !fs.existsSync(GAME)) throw new Error("설정된 사이트 또는 게임 경로를 찾지 못했습니다.");
  if (!fs.existsSync(path.join(GAME, "locales", "ko"))) throw new Error("게임 locales/ko 폴더를 찾지 못했습니다.");
  const actual = path.resolve(gitText(SITE, ["rev-parse", "--show-toplevel"]));
  if (normalize(actual) !== normalize(SITE)) throw new Error("지정 경로가 사이트 저장소 루트가 아닙니다.");
  if (gitText(SITE, ["branch", "--show-current"]) !== "main") throw new Error("사이트 저장소의 main 브랜치에서 실행해 주세요.");
  insistClean();
  const head = gitText(SITE, ["rev-parse", "HEAD"]);
  for (const script of SCRIPT_ORDER) requireFile(path.join(SITE, "tools", script));
  const terms = await readPrivateTerms();
  console.log("비공개 제외 목록 " + terms.length + "개 확인.");
  const env = { ...process.env, HE_PRIVATE_EXCLUDES: EXCLUDES };

  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "he-site-update-"));
  const stage = path.join(tempRoot, "worktree");
  console.log("\n임시 Git 작업 공간에서 추출합니다. 실패 시 원본 사이트 파일은 그대로 유지됩니다.");
  gitAt(SITE, ["worktree", "add", "--detach", "--quiet", stage, head]);
  stagedWorktree = stage;

  for (let i = 0; i < SCRIPT_ORDER.length; i++) {
    const script = SCRIPT_ORDER[i];
    console.log("\n[" + (i + 1) + "/" + SCRIPT_ORDER.length + "] " + script);
    run(process.execPath, [path.join(stage, "tools", script), ...buildArgs(script)], { cwd: stage, env });
  }

  const changes = listChanges(stage);
  if (!changes.length) {
    console.log("\n사이트에 갱신할 변경 사항이 없습니다.");
    return;
  }
  const { writes, deletes } = inspectChanges(stage, changes, terms);
  if (deletes.length) {
    console.log("\n삭제 예정 에셋 " + deletes.length + "개:");
    for (const rel of deletes.slice(0, 20)) console.log("  " + rel);
    if (deletes.length > 20) console.log("  ...");
    if (!process.stdin.isTTY) throw new Error("에셋 삭제는 직접 확인이 필요합니다.");
    const answer = await askInterface().question("이 에셋 삭제까지 반영할까요? [y/N]: ");
    if (answer.trim().toLowerCase() !== "y") {
      console.log("원본 사이트 파일을 변경하지 않았습니다.");
      return;
    }
  }

  insistClean();
  if (gitText(SITE, ["rev-parse", "HEAD"]) !== head) throw new Error("추출 중 사이트 커밋이 바뀌었습니다. 다시 실행해 주세요.");
  console.log("\n검사 통과: 생성/수정 " + writes.length + "개, 삭제 " + deletes.length + "개.");
  applyChanges(stage, writes, deletes);
  console.log("사이트 로컬 데이터 갱신 완료. GitHub에는 아직 업로드하지 않았습니다.");
  gitAt(SITE, ["-c", "core.quotePath=false", "status", "--short"]);
  gitAt(SITE, ["diff", "--stat"]);

  if (NO_PUBLISH || !process.stdin.isTTY) {
    console.log("\n변경 사항을 검토한 후 직접 커밋 및 푸시해 주세요.");
    return;
  }
  const answer = await askInterface().question("\n변경 사항을 GitHub main에 커밋하고 업로드할까요? [y/N]: ");
  if (answer.trim().toLowerCase() !== "y") {
    console.log("로컬 갱신만 완료했습니다.");
    return;
  }
  // Do not stage unrelated files or files that changed while waiting for approval.
  const currentChanges = listChanges(SITE);
  if (JSON.stringify(currentChanges) !== JSON.stringify(changes)) throw new Error("검토 중 변경 파일 목록이 달라졌습니다. 자동 업로드를 중단합니다.");
  // Recheck private terms on final local files before writing Git history.
  inspectChanges(SITE, currentChanges.filter(rel => fs.existsSync(path.resolve(SITE, rel))), terms);
  gitAt(SITE, ["add", "-A", "--", "assets"]);
  gitAt(SITE, ["commit", "-m", COMMIT_MESSAGE]);
  gitAt(SITE, ["push", "origin", "main"]);
  console.log("\nGitHub 업로드 성공. GitHub Pages 배포 상태를 확인해 주세요.");
}

main().catch(error => {
  console.error("\n[중단] " + error.message);
  console.error("업로드가 완료되었다는 메시지가 없다면 GitHub 푸시 성공을 가정하지 마세요.");
  process.exitCode = 1;
}).finally(() => {
  if (rl) rl.close();
  if (stagedWorktree) {
    try {
      // Only the disposable, detached worktree is removed.
      gitAt(SITE, ["worktree", "remove", "--force", stagedWorktree]);
    } catch (error) {
      console.error("임시 작업 공간 정리 실패: " + stagedWorktree + "\n" + error.message);
      process.exitCode = 1;
      return;
    }
  }
  if (tempRoot) {
    try { fs.rmdirSync(tempRoot); } catch {}
  }
});
