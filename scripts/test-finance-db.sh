#!/bin/bash
# Corre scripts/test-finance-db.sql contra la base (todo se deshace al final).
# Necesita SUPABASE_ACCESS_TOKEN y SUPABASE_PROJECT_ID en .env.local.
set -e
cd "$(dirname "$0")/.."
set -a && source .env.local && set +a
OUT=$(curl -s -X POST "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_ID/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \
  -d "$(jq -n --rawfile q scripts/test-finance-db.sql '{query:$q}')")
MSG=$(echo "$OUT" | jq -r '.message // .' | grep -o 'RESULT:.*' || echo "$OUT")
echo "$MSG"
echo "$MSG" | grep -q ', 0 fallas' || exit 1
