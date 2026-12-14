#!/bin/sh
# Image entrypoint. It runs in the main shell, then execs the official
# /docker-entrypoint.sh so envsubst can fill ${CSP_SCRIPT_ORIGINS}.
# A script under /docker-entrypoint.d/ runs in a pipeline subshell, where
# exit 1 does not stop the container. A missing origins file or any line
# that is not https://host (no path) aborts startup. An empty file is valid
# and leaves script-src at 'self', 'wasm-unsafe-eval', and data:,
# style-src at 'self', 'unsafe-inline', and data:,
# img-src at 'self', data:, and blob:,
# and media-src and connect-src at 'self' and data:.
set -e

origins_file=/etc/nginx/csp-script-origins.txt

if [ ! -f "$origins_file" ]; then
    echo "csp-script-origins: ${origins_file} is missing" >&2
    exit 1
fi

origins=
while IFS= read -r line || [ -n "$line" ]; do
    cr=$(printf '\r')
    line=${line%"$cr"}
    case "$line" in
        ''|\#*) continue ;;
    esac
    if ! printf '%s\n' "$line" | grep -Eq \
        '^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
    then
        echo "csp-script-origins: invalid origin: ${line}" >&2
        exit 1
    fi
    origins="${origins}${origins:+ }${line}"
done < "$origins_file"

export CSP_SCRIPT_ORIGINS="$origins"
exec /docker-entrypoint.sh "$@"
