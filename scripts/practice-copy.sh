#!/usr/bin/env bash
# Makes or renews the practice copy of the app, for the crew to try things in.
# Run it in Google Cloud Shell. It only reads the live service, never changes it.
#   bash <(curl -fsSL <address of this file>) <Neon endpoint of the practice database, ep-...>
# The first time it works out the practice database address from the live one, and
# asks for it only when it can't. Later runs only move the copy to the live version.
set -euo pipefail

ENDPOINT="${1:-}"
PROJECT=farm-tasks-ngatimoti
REGION=australia-southeast1
LIVE=farm-tasks
COPY=farm-tasks-practice
SECRET=farm-tasks-practice-database

case "$ENDPOINT" in ep-*) ;; *) echo "Give the endpoint of the practice database (ep-...)."; exit 1 ;; esac

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
live_endpoint_guard() { case "$(cat "$work/live.json")" in *"$ENDPOINT"*) echo "That endpoint belongs to the live app. Nothing was changed."; exit 1 ;; esac; }
run() { gcloud "$@" --project="$PROJECT" --quiet; }

run run services describe "$LIVE" --region="$REGION" --format=json > "$work/live.json"
live_endpoint_guard

if run secrets versions access latest --secret="$SECRET" > "$work/address" 2>/dev/null && grep -q "$ENDPOINT" "$work/address"; then
  echo "The practice database address is already saved."
else
  # A copied Neon database keeps the sign-in of the live one, so only the endpoint in the address differs.
  live_address() {
    local where
    where="$(python3 - "$work/live.json" <<'PY'
import json, sys
env = json.load(open(sys.argv[1]))["spec"]["template"]["spec"]["containers"][0].get("env", [])
item = next((e for e in env if e["name"] == "DATABASE_URL"), {})
ref = item.get("valueFrom", {}).get("secretKeyRef")
print(f"secret {ref['name']} {ref['key']}" if ref else f"value {item.get('value', '')}")
PY
)"
    case "$where" in
      "secret "*) set -- $where; run secrets versions access "$3" --secret="$2" ;;
      *) printf %s "${where#value }" ;;
    esac
  }
  address="$(live_address 2>/dev/null | sed -E "s/@ep-[a-z0-9]+-[a-z0-9]+-[a-z0-9]+/@$ENDPOINT/" || true)"
  case "$address" in
    postgres*"@$ENDPOINT"[.-]*) echo "Made the practice database address from the live one." ;;
    *)
      read -rsp "Paste the practice database address from Neon and press Enter (it stays hidden): " address
      echo
      ;;
  esac
  case "$address" in
    postgres*"$ENDPOINT"*) ;;
    *) echo "That is not the address of the practice database. Nothing was changed. Run the same line again."; exit 1 ;;
  esac
  run secrets describe "$SECRET" > /dev/null 2>&1 || run secrets create "$SECRET" --replication-policy=automatic
  printf %s "$address" | run secrets versions add "$SECRET" --data-file=-
fi

python3 - "$work" "$COPY" "$REGION" "$SECRET" <<'PY'
import json, sys
work, copy, region, secret = sys.argv[1:]
live = json.load(open(f"{work}/live.json"))
number = live["metadata"]["namespace"]
template = live["spec"]["template"]
keep = {k: v for k, v in live["metadata"].get("annotations", {}).items()
        if k in ("run.googleapis.com/ingress", "run.googleapis.com/invoker-iam-disabled")}
shape = {k: v for k, v in template["metadata"].get("annotations", {}).items() if not k.startswith("client.knative.dev/") and not k.startswith("run.googleapis.com/client-")}
shape.update({"autoscaling.knative.dev/minScale": "0", "autoscaling.knative.dev/maxScale": "1"})
box = template["spec"]["containers"][0]
own = {"DATABASE_URL", "PRACTICE_COPY", "FARM_PUBLIC_ORIGIN", "FARM_IN_PROCESS_SCHEDULERS"}
box["env"] = [item for item in box.get("env", []) if item["name"] not in own] + [
    {"name": "DATABASE_URL", "valueFrom": {"secretKeyRef": {"name": secret, "key": "latest"}}},
    {"name": "PRACTICE_COPY", "value": "true"},
    {"name": "FARM_PUBLIC_ORIGIN", "value": f"https://{copy}-{number}.{region}.run.app"},
    {"name": "FARM_IN_PROCESS_SCHEDULERS", "value": "false"},
]
# No namespace: with one, gcloud looks up the project number through the Cloud Resource Manager API, which this project has off.
json.dump({"apiVersion": live["apiVersion"], "kind": live["kind"], "metadata": {"name": copy, "annotations": keep},
           "spec": {"template": {"metadata": {"annotations": shape}, "spec": template["spec"]}, "traffic": [{"percent": 100, "latestRevision": True}]}},
          open(f"{work}/copy.json", "w"))
open(f"{work}/account", "w").write(template["spec"].get("serviceAccountName") or f"{number}-compute@developer.gserviceaccount.com")
open(f"{work}/open", "w").write("yes" if keep.get("run.googleapis.com/invoker-iam-disabled") == "true" else "")
open(f"{work}/address-of-app", "w").write(f"https://{copy}-{number}.{region}.run.app")
PY

run secrets add-iam-policy-binding "$SECRET" --member="serviceAccount:$(cat "$work/account")" --role=roles/secretmanager.secretAccessor > /dev/null
run run services replace "$work/copy.json" --region="$REGION"
# The app does its own sign-in, the same as the live one.
[ -n "$(cat "$work/open")" ] || run run services add-iam-policy-binding "$COPY" --region="$REGION" --member=allUsers --role=roles/run.invoker > /dev/null

echo
echo "Ready. The practice app is at:"
cat "$work/address-of-app"
echo
