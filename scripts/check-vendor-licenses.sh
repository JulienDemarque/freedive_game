#!/usr/bin/env bash
# Ensure vendored / third-party binary assets keep accompanying license files.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

failures=0

require_license_for_glb() {
  local glb="$1"
  local dir base stem candidates found
  dir="$(dirname "$glb")"
  base="$(basename "$glb")"
  stem="${base%.glb}"
  stem="${stem%.GLB}"

  candidates=(
    "$dir/LICENSE-${stem}.txt"
    "$dir/LICENSE-${stem}.md"
    "$dir/LICENSE_${stem}.txt"
    "$dir/LICENSE.txt"
    "$dir/LICENSE"
    "$dir/LICENSE.md"
    "$dir/COPYING"
  )

  found=0
  for c in "${candidates[@]}"; do
    if [[ -f "$c" ]]; then
      found=1
      echo "OK  $glb → $(basename "$c")"
      break
    fi
  done

  if [[ "$found" -eq 0 ]]; then
    echo "MISSING license for $glb (expected e.g. LICENSE-${stem}.txt next to the GLB)"
    failures=$((failures + 1))
  fi
}

# Character GLBs (MakeHuman / base mesh third-party bodies).
if [[ -d assets/character ]]; then
  shopt -s nullglob
  glbs=(assets/character/*.glb assets/character/*.GLB)
  shopt -u nullglob
  if [[ ${#glbs[@]} -eq 0 ]]; then
    echo "No GLBs under assets/character (nothing to check)."
  else
    for glb in "${glbs[@]}"; do
      require_license_for_glb "$glb"
    done
  fi

  if [[ ! -f assets/character/ATTRIBUTION.md ]]; then
    echo "MISSING assets/character/ATTRIBUTION.md"
    failures=$((failures + 1))
  else
    echo "OK  assets/character/ATTRIBUTION.md"
  fi
else
  echo "assets/character not present — skipping character license check."
fi

# Optional vendor tree: every top-level entry needs a license nearby.
if [[ -d assets/vendor ]]; then
  shopt -s nullglob
  entries=(assets/vendor/*)
  shopt -u nullglob
  if [[ ${#entries[@]} -eq 0 ]]; then
    echo "assets/vendor is empty — OK."
  else
    for entry in "${entries[@]}"; do
      name="$(basename "$entry")"
      if [[ "$name" == LICENSE* || "$name" == COPYING* || "$name" == ATTRIBUTION* || "$name" == NOTICE* ]]; then
        echo "OK  vendor license/attribution file: $entry"
        continue
      fi
      if [[ -d "$entry" ]]; then
        shopt -s nullglob
        licenses=("$entry"/LICENSE* "$entry"/COPYING* "$entry"/ATTRIBUTION* "$entry"/NOTICE*)
        shopt -u nullglob
        if [[ ${#licenses[@]} -eq 0 ]]; then
          echo "MISSING license/attribution under $entry/"
          failures=$((failures + 1))
        else
          echo "OK  $entry/ → $(basename "${licenses[0]}")"
        fi
      else
        # Loose file under vendor: require a sibling LICENSE or ATTRIBUTION.
        shopt -s nullglob
        siblings=(assets/vendor/LICENSE* assets/vendor/COPYING* assets/vendor/ATTRIBUTION* assets/vendor/NOTICE*)
        shopt -u nullglob
        if [[ ${#siblings[@]} -eq 0 ]]; then
          echo "MISSING top-level LICENSE/ATTRIBUTION in assets/vendor/ for $entry"
          failures=$((failures + 1))
        else
          echo "OK  $entry covered by $(basename "${siblings[0]}")"
        fi
      fi
    done
  fi
else
  echo "assets/vendor not present — skipping vendor tree check."
fi

if [[ "$failures" -ne 0 ]]; then
  echo
  echo "Vendored asset license check failed ($failures issue(s))."
  exit 1
fi

echo
echo "Vendored asset license check passed."
