#!/usr/bin/env bash
# Makes or renews the practice copy of the app, for the crew to try things in.
# Run it in Google Cloud Shell. It only reads the live service, never changes it.
#   bash <(curl -fsSL <address of this file>) <Neon endpoint of the practice database, ep-...>
# The first time it asks for the practice database address. Later runs only move
# the copy to the version that is live now.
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
run() { gcloud "$@" --project="$PROJECT" --quiet; }

run run services describe "$LIVE" --region="$REGION" --format=json > "$work/live.json"

if run secrets versions access latest --secret="$SECRET" > "$work/address" 2>/dev/null && grep -q "$ENDPOINT" "$work/address"; then
  echo "The practice database address is already saved."
else
  read -rsp "Paste the practice database address from Neon and press Enter (it stays hidden): " address
  echo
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
json.dump({"apiVersion": live["apiVersion"], "kind": live["kind"], "metadata": {"name": copy, "namespace": number, "annotations": keep},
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
