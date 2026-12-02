#!/usr/bin/env sh
# 文件: .github/scripts/build-code.sh
# 功能: 生成单调递增的构建号，用作 module.prop 的 versionCode
# 说明: 上游用提交数当构建号；fork 从上游 8.7.4 重建后提交数会低于旧 fork 的最后一个版本
#       （旧 main 为 1172，重建基线为 1139），直接用提交数会被模块更新器和安装脚本判为降级。
#       因此加一个下限：提交数低于下限时用下限，越过之后自动改用真实提交数。
# 用法: 在仓库根目录执行 sh .github/scripts/build-code.sh
# 依赖: POSIX sh、git

set -eu

# 下限必须大于旧 fork 已发布的任何 versionCode。旧 main 最后一次发布为 1172。
FLOOR=1200

COUNT="$(git rev-list --count HEAD)"

if [ "$COUNT" -lt "$FLOOR" ]; then
  COUNT="$FLOOR"
fi

printf '%s\n' "$COUNT"
