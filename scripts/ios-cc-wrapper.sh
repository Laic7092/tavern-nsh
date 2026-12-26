#!/bin/sh
# Work around NSH 0.10.1's iOS runner dropping the quickjs static library
# from the final link command. Only touch iOS link invocations; compile and
# host-link calls pass straight through to the real compiler.
REAL_CC="${IOS_REAL_CC:-/usr/bin/cc}"

case " $* " in
  *" -c "*|*" -E "*|*" -S "*)
    exec "$REAL_CC" "$@"
    ;;
esac

case " $* " in
  *" -target arm64-apple-ios"*)
    case " $* " in
      *" -lquickjs "*) exec "$REAL_CC" "$@" ;;
    esac
    ROOT="${IOS_LINK_ROOT:-$PWD}"
    if [ ! -d "$ROOT/target" ]; then
      dir="$PWD"
      while [ "$dir" != "/" ]; do
        if [ -d "$dir/target" ]; then
          ROOT="$dir"
          break
        fi
        dir=$(dirname "$dir")
      done
    fi
    LIB=""
    for candidate in \
      "$ROOT"/target/*/runner/build/quickjs-jit-sys-*/out/libquickjs.a \
      "$ROOT"/target/runner/build/quickjs-jit-sys-*/out/libquickjs.a
    do
      if [ -f "$candidate" ]; then
        LIB="$candidate"
        break
      fi
    done
    if [ -z "$LIB" ] && [ -d "$ROOT/target" ]; then
      LIB=$(find "$ROOT/target" -path '*quickjs-jit-sys-*/out/libquickjs.a' -print -quit 2>/dev/null || true)
    fi
    if [ -n "$LIB" ]; then
      echo "ios-cc-wrapper: linking $LIB" >&2
      exec "$REAL_CC" "$@" -L"$(dirname "$LIB")" -lquickjs
    fi
    echo "ios-cc-wrapper: no libquickjs.a found under $ROOT/target" >&2
    ;;
esac

exec "$REAL_CC" "$@"
