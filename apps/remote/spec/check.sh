#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $(tla --version) == 'tla 0.24.12' ]]
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
check(){
 local name=$1 expected=$2 rc=0
 cat >"$work/test.cfg"
 tla "$name.tla" --config "$work/test.cfg" --max-states 200000 --max-depth 200 >"$work/log" 2>&1 || rc=$?
 if grep -Eiq "failed to parse|unrecognized|unsupported|ignored property" "$work/log";then cat "$work/log";exit 1;fi
 if [[ $expected == pass ]]; then
   if [[ $rc != 0 ]] || ! grep -q 'Model checking complete. No errors found' "$work/log" || grep -Eiq 'truncat|inconclusive|limit reached' "$work/log"; then cat "$work/log"; exit 1;fi
   grep -Eq 'Reachable states: [1-9]' "$work/log"
   echo "$name $(grep 'Reachable states:' "$work/log")"
 else
   if [[ $rc != 1 ]] || ! grep -Eq "$expected" "$work/log"; then cat "$work/test.cfg" "$work/log"; exit 1;fi
   if [[ -n ${TRACES:-} ]]; then mkdir -p "$TRACES"; cp "$work/log" "$TRACES/$name-$label.txt";fi
 fi
}
label=broken
check Calibration 'Broken.*violated' <<< $'INIT Init\nNEXT Next\nINVARIANT Broken'
label=deadlock
check Calibration 'Deadlock detected' <<< $'INIT Init\nNEXT Advance'
label=unfair
check Calibration 'Liveness property violated: Done' <<< $'SPECIFICATION Unfair\nPROPERTY Done'
label=lasso
check Calibration 'Cycle' <<< $'INIT Init\nNEXT Loop\nPROPERTY Never'
check Calibration pass <Calibration.cfg
for model in Gossip Deck Lifecycle Transfer Connection Stage Queue Registers Digest; do
 check "$model" pass <"$model.cfg"
 label=witness
 { cat "$model.cfg"; echo "INVARIANT Witness"; } | check "$model" 'Witness.*violated'
 for label in $(awk '/ = TRUE/{print $1}' "$model.cfg"); do
  sed "s/$label = TRUE/$label = FALSE/" "$model.cfg" | check "$model" 'violated'
 done
done
for n in 2 3 ${LARGE:+4};do
 for mesh in FALSE TRUE;do
 sed "s/N = 3/N = $n/;s/Mesh = FALSE/Mesh = $mesh/" Gossip.cfg | check Gossip pass
 done
done
