#!/usr/bin/env bash
# 사료 주문 서버(Apps Script) 올리기 + 웹앱 배포 (같은 주소 유지)
# 사용: gas-saryo/deploy.sh "바뀐 내용 한 줄"
# 처음: npx -y @google/clasp@3 login 후 실행하면 프로젝트를 새로 만든다.
set -euo pipefail
cd "$(dirname "$0")"
MSG="${1:?바뀐 내용을 한 줄로 적어 주세요}"
CLASP="npx -y @google/clasp@3"

if [ ! -f .clasp.json ]; then
  # create 가 appsscript.json 을 기본값으로 덮어써서 미리 보관했다가 되돌림
  cp appsscript.json /tmp/saryo_manifest.json
  $CLASP create --type standalone --title "사료주문 서버" --rootDir .
  cp /tmp/saryo_manifest.json appsscript.json
fi
$CLASP push -f

if [ -f .deploy_id ]; then
  $CLASP deploy -i "$(cat .deploy_id)" -d "$(date +%m/%d) $MSG"
else
  $CLASP deploy -d "$(date +%m/%d) $MSG" | tee /tmp/saryo_deploy.txt
  grep -oE 'AKfyc[A-Za-z0-9_-]+' /tmp/saryo_deploy.txt | head -1 > .deploy_id
fi
EXEC="https://script.google.com/macros/s/$(cat .deploy_id)/exec"
echo "웹앱 주소: $EXEC"
curl -sL "$EXEC" | head -c 200; echo
