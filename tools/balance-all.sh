#!/bin/sh
# Plays every strategy over several seeds, three games at a time, and prints the results in order.
# Usage: tools/balance-all.sh [hours]
export dir=$(mktemp -d) hours=${1:-9}
printf '%s\n' "1 trader" "2 builder" "3 warlord" "4 diplomat" "5 slayer" "6 privateer" "7 warlord" "8 privateer" "9 idle" |
  xargs -P 3 -L 1 sh -c 'nice npx tsx tools/balance.ts "$1" "$hours" "$2" > "$dir/$1" 2>&1' play
cat "$dir"/*
rm -r "$dir"
