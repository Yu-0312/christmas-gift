#!/bin/sh
gift_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1
gift_html="$gift_dir/開始遊玩.html"
if [ ! -f "$gift_html" ]; then
  printf '%s\n' '找不到「開始遊玩.html」。請完整解壓縮下載的 ZIP，再開啟此檔案。'
  exit 1
fi
if command -v xdg-open >/dev/null 2>&1; then
  exec xdg-open "$gift_html"
elif command -v gio >/dev/null 2>&1; then
  exec gio open "$gift_html"
elif command -v open >/dev/null 2>&1; then
  exec open "$gift_html"
else
  printf '%s\n' '請用桌面瀏覽器開啟以下檔案：' "$gift_html"
  exit 1
fi
