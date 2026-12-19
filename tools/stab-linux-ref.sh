#!/bin/sh
# [2026-12-18 09:05 PM Johnny Chu - Chu Hoàng Anh] STAB RS-01 / PS-01 — chạy verifier tải trên máy linux-ref (Q-STAB-1/2 A) và gộp bằng chứng vào cây làm việc.
#   linux-ref = MỘT container postgres:16 (Debian bookworm) giới hạn cgroup 2 CPU + 4 GiB (--cpus=2 --memory=4g), Node 22 chép vào qua volume,
#   Postgres chạy NGAY trong container (không qua mạng của máy chủ). Verifier tự kiểm cgroup (cpu.max "200000 100000", memory.max 4294967296).
#   Mã lấy từ commit HEAD đã commit (git bundle), không từ cây làm việc; bằng chứng (.bizcity/evidence) và tệp sinh ra ghi ra ../linux-evidence.
#   Dùng (Git Bash trên Windows hoặc Linux, tại gốc repo, cây làm việc sạch):
#     sh tools/stab-linux-ref.sh RS-01,PS-01 [deep|pr]
#     sh tools/stab-linux-ref.sh --script packages/platform/test/inspect/do-ps01.mjs   (chạy một script đo trên linux-ref, in kết quả; không đổi bằng chứng)
# [2026-12-18 10:38 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — thêm chế độ --script
#   Kết quả: docs/trust/stability-evidence-latest.json + STABILITY-MATURITY.md được chép đè từ lượt --only; commit nếu đúng như đo.
set -e
SCRIPT=""; if [ "$1" = "--script" ]; then SCRIPT="${2:?cần đường dẫn script}"; ONLY=""; BUDGET=""; else ONLY="${1:?cần danh sách mã thuộc tính, vd RS-01,PS-01}"; BUDGET="${2:-deep}"; fi
[ -z "$(git status --porcelain)" ] || { echo "✗ cây làm việc có thay đổi chưa commit — linux-ref chỉ chạy mã đã commit"; exit 1; }
ROOT="$(pwd)"; case "$(uname -s)" in MINGW*|MSYS*) ROOT="$(pwd -W)";; esac
OUT="$ROOT/../linux-evidence/stab-$(date -u +%Y%m%dT%H%M%SZ)"; mkdir -p "$OUT"
NAME="oc-stab-linuxref-$$"
git bundle create "$OUT/head.bundle" HEAD --tags >/dev/null 2>&1
export MSYS_NO_PATHCONV=1
docker volume inspect node22 >/dev/null 2>&1 || { docker volume create node22 >/dev/null; docker run --rm -v node22:/n node:22-bookworm cp -a /usr/local/. /n/; }
docker run -d --name "$NAME" --cpus=2 --memory=4g --shm-size=1g -e POSTGRES_USER=octest -e POSTGRES_PASSWORD=octest \
  -v node22:/opt/node:ro -v "$OUT":/out -v "$ROOT/../bizcity-platform":/bizcity-platform:ro postgres:16 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
docker exec "$NAME" sh -c 'for i in $(seq 1 60); do pg_isready -q -U octest && exit 0; sleep 1; done; exit 1'
docker exec -e ONLY="$ONLY" -e BUDGET="$BUDGET" -e SCRIPT="$SCRIPT" "$NAME" sh -c '
  set -e
  export PATH=/opt/node/bin:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
  apt-get update -qq >/dev/null && apt-get install -y -qq git >/dev/null
  git config --global user.name t && git config --global user.email t@test.invalid
  git clone -q /out/head.bundle /w && cd /w && git log --oneline -1
  echo "cgroup cpu.max=$(cat /sys/fs/cgroup/cpu.max) memory.max=$(cat /sys/fs/cgroup/memory.max) · node $(node -v)"
  corepack pnpm install --frozen-lockfile --reporter=silent >/out/install.log 2>&1 || { tail -20 /out/install.log; exit 1; }
  corepack pnpm -r run build >/out/build.log 2>&1 || { tail -30 /out/build.log; exit 1; }
  # [2026-12-19 05:15 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — linux-ref là container trên máy dev dùng chung: ghi tải MÁY CHỦ (/proc/loadavg không theo cgroup)
  #   mỗi 2 giây trong suốt lượt ⇒ /out/host-load.txt (tóm tắt in ở cuối, phía máy chủ). Cùng mã mà p95 lệch xa giữa hai lượt thì đối chiếu tải máy chủ trước khi đoán mã.
  echo "host_cpus=$(grep -c ^processor /proc/cpuinfo)" > /out/host-load.txt
  ( while :; do echo "$(date -u +%H:%M:%S) $(cut -d" " -f1-3 /proc/loadavg)" >> /out/host-load.txt; sleep 2; done ) &
  if [ -n "$SCRIPT" ]; then STAB_MACHINE=linux-ref TEST_DATABASE_URL=postgres://octest:octest@127.0.0.1:5432/postgres node "$SCRIPT" 2>&1 | tee /out/script.log; exit 0; fi
  STAB_MACHINE=linux-ref STAB_TAP_DIR=/out/tap TEST_DATABASE_URL=postgres://octest:octest@127.0.0.1:5432/postgres \
    node tools/stability-maturity.mjs --run --budget="$BUDGET" --only="$ONLY" 2>&1 | tee /out/run.log
  cp docs/trust/stability-evidence-latest.json docs/trust/STABILITY-MATURITY.md /out/
  cp -a .bizcity/evidence /out/evidence
'
# [2026-12-19 05:15 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 — tóm tắt tải máy chủ của lượt
[ -f "$OUT/host-load.txt" ] && awk 'NR==1{h=$0; next} {if(min==""||$2<min)min=$2; if($2>max)max=$2; n++} END{print "tải máy chủ (" h "): loadavg 1 phút thấp nhất " min " · cao nhất " max " · " n " mẫu — " FILENAME}' "$OUT/host-load.txt"
[ -n "$SCRIPT" ] && { echo "✓ kết quả script: $OUT/script.log"; exit 0; }
cp "$OUT/stability-evidence-latest.json" "$OUT/STABILITY-MATURITY.md" docs/trust/
echo "✓ bằng chứng linux-ref đã chép vào docs/trust/ — sổ bằng chứng: $OUT/evidence"
