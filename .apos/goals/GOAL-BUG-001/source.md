# Lỗi

resolveAposCli cannot find APOS CLI installed from a release tarball (node_modules layout)

- Cho trước: APOS installed from release tarball at ~/workspace/apos/node_modules/apos/dist/cli.js, no APOS_CLI env, no apos on PATH
- Khi: state-reader, live-test or handover resolves the APOS CLI
- Thì: resolution succeeds via the node_modules layout instead of throwing Could not find the APOS CLI
- Gợi ý tái hiện (nơi lỗi hiện ra): src/apos-cli.ts
