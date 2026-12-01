#!/bin/sh
gift_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1
gift_html="$gift_dir/開始遊玩.html"
if [ ! -f "$gift_html" ]; then
  printf '%s\n' '找不到「開始遊玩.html」。請完整解壓縮下載的 ZIP，再開啟此檔案。'
  exit 1
fi
exec open "$gift_html"
