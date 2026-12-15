#!/usr/bin/env bash
# Fork-only: publishes one "Athenaeum N" GitHub release for everything merged since the last one,
# and tags the matching Docker image athenaeum-N so the NAS can roll back to it.
# Run by .github/workflows/fork-weekly-release.yml. Needs a full clone of main, GH_TOKEN and REPO.
# DRY_RUN=true prints the release instead of publishing it.
set -euo pipefail

: "${REPO:?REPO must be set, e.g. owner/name}"
DRY_RUN="${DRY_RUN:-false}"
FIRST_RELEASE_DAYS="${FIRST_RELEASE_DAYS:-7}"
UPSTREAM_URL="https://github.com/bookorbit/bookorbit"
TAG_PREFIX="athenaeum-"
image="ghcr.io/$(echo "$REPO" | tr '[:upper:]' '[:lower:]')"
summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"

image_exists() {
  docker buildx imagetools inspect "$1" > /dev/null 2>&1
}

# Upstream tags are fetched into their own namespace so they never become fork tags.
git fetch --quiet --no-tags "$UPSTREAM_URL" '+refs/tags/v*:refs/upstream-tags/v*' || echo "::warning::Could not read BookOrbit's version tags."

upstream_base() {
  local ref
  for ref in $(git for-each-ref --format='%(refname:short)' refs/upstream-tags | sort -t/ -k2 -rV); do
    if git merge-base --is-ancestor "$ref" "$1"; then
      echo "${ref#upstream-tags/v}"
      return
    fi
  done
}

prev_tag=$(git tag --list "${TAG_PREFIX}*" --sort=-v:refname | head -1)
prev_number=${prev_tag#"$TAG_PREFIX"}
number=$(( ${prev_number:-0} + 1 ))
tag="${TAG_PREFIX}${number}"

# The newest commit on main that has a published image: the same build `latest` gives the NAS.
target=""
for sha in $(git rev-list --first-parent --max-count=200 origin/main); do
  if [[ -n "$prev_tag" ]] && git merge-base --is-ancestor "$sha" "$prev_tag"; then
    break
  fi
  if image_exists "$image:sha-${sha:0:12}"; then
    target="$sha"
    break
  fi
done

if [[ -z "$target" ]]; then
  echo "### No release this week" >> "$summary"
  echo "Nothing new with a published image since ${prev_tag:-the start}." >> "$summary"
  exit 0
fi

if [[ -n "$prev_tag" ]]; then
  log_args=("$prev_tag..$target")
else
  log_args=("--since=${FIRST_RELEASE_DAYS} days ago" "$target")
fi

features=() fixes=() upstream=() other=()
while IFS=$'\t' read -r sha subject; do
  pr=""
  if [[ "$subject" =~ ^Merge\ pull\ request\ \#([0-9]+) ]] || [[ "$subject" =~ \(\#([0-9]+)\)$ ]]; then
    pr="${BASH_REMATCH[1]}"
  fi
  if [[ -n "$pr" ]] && info=$(gh api "repos/$REPO/pulls/$pr" --jq '[.title, .head.ref, .html_url] | @tsv' 2>/dev/null); then
    IFS=$'\t' read -r title branch url <<< "$info"
    link="([#$pr]($url))"
  else
    title="$subject" branch="" link="(${sha:0:7})"
  fi
  type=$(sed -nE 's/^([a-z]+)(\([^)]*\))?!?:.*/\1/p' <<< "$title")
  text=$(sed -E 's/^[a-z]+(\([^)]*\))?!?:[[:space:]]*//' <<< "$title")
  line="- ${text^} $link"
  if [[ "$branch" == upstream-sync-* ]]; then
    upstream+=("$line")
  elif [[ "$type" == feat ]]; then
    features+=("$line")
  elif [[ "$type" == fix ]]; then
    fixes+=("$line")
  else
    other+=("$line")
  fi
done < <(git log --first-parent --reverse --format=$'%H\t%s' "${log_args[@]}")

base=$(upstream_base "$target")
prev_base=""
[[ -n "$prev_tag" ]] && prev_base=$(upstream_base "$prev_tag")

if [[ -n "$base" ]]; then
  title="BookOrbit $base + Athenaeum $number"
else
  title="Athenaeum $number"
fi

section() {
  local heading="$1"
  shift
  (( $# )) || return 0
  printf '\n### %s\n\n' "$heading"
  printf '%s\n' "$@"
}

notes=$(mktemp)
{
  echo "Published $(TZ=America/Chicago date '+%A, %B %-d, %Y'). Built from [\`${target:0:12}\`](https://github.com/$REPO/commit/$target)."
  if [[ -z "$prev_tag" ]]; then
    echo
    echo "The first Athenaeum release. It lists the last ${FIRST_RELEASE_DAYS} days of changes."
  fi
  section "Features" "${features[@]}"
  section "Fixes" "${fixes[@]}"
  if (( ${#upstream[@]} )) || [[ -n "$prev_base" && -n "$base" && "$base" != "$prev_base" ]]; then
    printf '\n### Official BookOrbit updates\n\n'
    (( ${#upstream[@]} )) && printf '%s\n' "${upstream[@]}"
    if [[ -n "$base" && "$base" != "$prev_base" ]]; then
      if [[ -n "$prev_base" ]]; then
        echo "- Now based on BookOrbit $base (was $prev_base). [BookOrbit's notes]($UPSTREAM_URL/releases/tag/v$base)"
      else
        echo "- Based on BookOrbit $base. [BookOrbit's notes]($UPSTREAM_URL/releases/tag/v$base)"
      fi
    fi
  fi
  section "Other changes" "${other[@]}"
  cat <<NOTES

---

**Go back to this release:** in Dockhand, open the book-orbit stack, change the image to \`$image:$tag\`, then Redeploy. Change it back to \`$image:latest\` to get updates again.
NOTES
} > "$notes"

if [[ "$DRY_RUN" == "true" ]]; then
  {
    echo "### Dry run: $title (tag $tag)"
    echo
    cat "$notes"
  } >> "$summary"
  exit 0
fi

# Prints the image's digest, or nothing when the registry says this exact tag does not exist. Any other
# lookup error stops the run, so a failed lookup is never mistaken for a free tag.
digest() {
  local out
  if out=$(docker buildx imagetools inspect "$1" --format '{{json .Manifest.Digest}}' 2>&1); then
    echo "$out"
  elif [[ "$out" != "ERROR: $1: not found" ]]; then
    echo "::error::Could not look up $1: $out" >&2
    return 1
  fi
}
source_digest=$(digest "$image:sha-${target:0:12}")
existing_digest=$(digest "$image:$tag")
# A run that tagged the image but failed before the release was made leaves $tag behind. Re-using it
# for the same build is a safe retry; pointing it at another build would change a rollback tag.
if [[ -n "$existing_digest" && "$existing_digest" != "$source_digest" ]]; then
  echo "::error::$image:$tag already points at another build. Delete that image tag or the stray release, then run again."
  exit 1
fi
docker buildx imagetools create --tag "$image:$tag" "$image:sha-${target:0:12}"
gh release create "$tag" --repo "$REPO" --target "$target" --title "$title" --notes-file "$notes"
{
  echo "### Published $title"
  echo "- Tag: \`$tag\` at \`${target:0:12}\`"
  echo "- Image: \`$image:$tag\`"
} >> "$summary"
