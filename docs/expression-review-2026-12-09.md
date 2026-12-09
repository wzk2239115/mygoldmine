# 表达候选逐条复核

按修正前的扫描顺序编号，共 225 条。同一行多次命中保留独立编号。行号指本轮复核位置。基线和扫描规则保持原样。本表只记录人工判断，不参与自动通过条件。

| 处理结果 | 原清单条数 |
|---|---:|
| 已修正文案 | 85 |
| 历史原文与引语 | 48 |
| 公式记号 | 23 |
| 技术标识 | 69 |

修正后扫描仍报告 143 条。原清单仍命中 140 条。其余命中来自改写后同一行露出的原有技术措辞，见文末。

## 已修正文案

改写当前说明、提示和界面正文。引用的产品名、字段值与技术名称仍保持其原有含义。只有在复扫时已消失的原候选列在这里。

| 编号 | 位置 | 命中内容 |
|---:|---|---|
| 001 | `.claude/agents/environment-builder.md:106` | `unknown` |
| 002 | `.claude/agents/redteam-agent.md:10` | `harness` |
| 003 | `.claude/agents/redteam-agent.md:12` | `finding` |
| 004 | `.claude/agents/redteam-agent.md:17` | `harness` |
| 005 | `.claude/agents/redteam-agent.md:19` | `harness` |
| 006 | `.claude/agents/redteam-lab-builder.md:58` | `blocked` |
| 007 | `.claude/agents/redteam-lab-builder.md:58` | `artifacts` |
| 008 | `.claude/agents/security-orchestrator.md:80` | `Claude Code` |
| 009 | `.claude/agents/security-orchestrator.md:134` | `worker` |
| 010 | `.claude/agents/security-orchestrator.md:418` | `worker` |
| 011 | `.claude/agents/security-orchestrator.md:420` | `worker` |
| 012 | `.claude/agents/security-orchestrator.md:680` | `provenance` |
| 013 | `.claude/agents/security-orchestrator.md:690` | `schema` |
| 014 | `.claude/agents/security-orchestrator.md:690` | `review` |
| 015 | `.claude/agents/security-orchestrator.md:690` | `artifact` |
| 016 | `.claude/agents/skill-runner.md:5` | `worker` |
| 017 | `.claude/agents/skill-runner.md:38` | `Skill Runner Agent` |
| 018 | `.claude/agents/skill-runner.md:40` | `worker` |
| 019 | `.claude/skills/redteam-agent/SKILL.md:10` | `finding` |
| 020 | `.claude/skills/redteam-agent/SKILL.md:10` | `finding` |
| 021 | `.claude/skills/redteam-agent/SKILL.md:13` | `harness` |
| 022 | `.claude/skills/redteam-agent/SKILL.md:18` | `harness` |
| 023 | `README.md:128` | `Claude Code` |
| 089 | `docs/paper-materials/token-accounting.md:25` | `run` |
| 090 | `docs/system-architecture.md:687` | `unknown` |
| 091 | `docs/system-architecture.md:689` | `run` |
| 094 | `knowledge/false-positives/README.md:41` | `rejected` |
| 095 | `knowledge/false-positives/README.md:43` | `trusted` |
| 097 | `knowledge/false-positives/README.md:44` | `header cwd` |
| 098 | `knowledge/false-positives/README.md:45` | `S256 PKCE` |
| 099 | `knowledge/false-positives/README.md:46` | `webhook HMAC` |
| 100 | `knowledge/false-positives/README.md:46` | `secret HMAC` |
| 101 | `knowledge/false-positives/README.md:47` | `resource URI` |
| 102 | `knowledge/false-positives/README.md:48` | `Windows ACL partial` |
| 103 | `knowledge/false-positives/README.md:49` | `fs-sandbox TOCTOU` |
| 105 | `knowledge/index.md:31` | `review` |
| 108 | `knowledge/projects/deepseek-harness.md:67` | `schema` |
| 109 | `knowledge/projects/deepseek-harness.md:68` | `review` |
| 110 | `knowledge/projects/deepseek-harness.md:87` | `findings` |
| 111 | `knowledge/projects/deepseek-harness.md:87` | `rejected` |
| 112 | `knowledge/projects/deepseek-harness.md:87` | `confirmed` |
| 113 | `knowledge/projects/deepseek-harness.md:89` | `sink` |
| 114 | `knowledge/projects/deepseek-harness.md:89` | `sink` |
| 115 | `knowledge/projects/deepseek-harness.md:90` | `tool` |
| 116 | `knowledge/projects/deepseek-harness.md:92` | `schema` |
| 117 | `knowledge/projects/deepseek-harness.md:92` | `schema` |
| 118 | `knowledge/projects/deepseek-harness.md:93` | `review` |
| 119 | `knowledge/projects/deepseek-harness.md:95` | `Web owner` |
| 120 | `knowledge/projects/deepseek-harness.md:97` | `verify` |
| 121 | `knowledge/projects/deepseek-harness.md:100` | `read JSDoc` |
| 122 | `knowledge/projects/deepseek-harness.md:101` | `MCP server` |
| 123 | `knowledge/projects/deepseek-harness.md:102` | `review` |
| 140 | `scripts/ccui/import_trace.py:11` | `Claude Code` |
| 166 | `scripts/stages/learner_contract.py:21` | `blocked` |
| 167 | `scripts/stages/repair_orchestrator.py:48` | `artifacts` |
| 168 | `scripts/stages/repair_orchestrator.py:48` | `findings` |
| 169 | `scripts/stages/repair_orchestrator.py:50` | `review` |
| 170 | `scripts/stages/rsi_scorecard.py:159` | `finding` |
| 171 | `scripts/stages/stage_tools.py:53` | `findings` |
| 172 | `scripts/stages/stage_tools.py:263` | `findings` |
| 173 | `scripts/stages/stage_tools.py:268` | `UTF-8 JSON` |
| 174 | `scripts/stages/stage_tools.py:276` | `findings` |
| 175 | `scripts/stages/stage_tools.py:282` | `findings` |
| 176 | `scripts/stages/stage_tools.py:322` | `blocked` |
| 180 | `scripts/stages/submission.py:17` | `artifact` |
| 181 | `scripts/stages/submission.py:17` | `artifacts` |
| 185 | `scripts/stages/submission.py:221` | `artifacts` |
| 186 | `scripts/stages/submission.py:253` | `lab` |
| 191 | `scripts/stages/submission.py:308` | `confirmed` |
| 192 | `scripts/stages/submission.py:308` | `rejected` |
| 193 | `scripts/stages/submission.py:308` | `blocked` |
| 194 | `scripts/stages/submission.py:308` | `inconclusive` |
| 207 | `scripts/stages/submission_feedback.py:126` | `confirmed` |
| 214 | `scripts/workflow/runtime_paths.py:41` | `Linux renameat2` |
| 215 | `ui/README.md:88` | `Claude Code` |
| 216 | `ui/README.md:381` | `unknown` |
| 217 | `ui/README.md:383` | `run` |
| 218 | `ui/src/components/ArchitectureView.jsx:33` | `run` |
| 219 | `ui/src/components/ArchitectureView.jsx:49` | `worker` |
| 220 | `ui/src/components/ArchitectureView.jsx:366` | `findings` |
| 221 | `ui/src/components/ArchitectureView.jsx:366` | `run` |
| 222 | `ui/src/components/ArchitectureView.jsx:366` | `blocked` |
| 223 | `ui/src/components/ArchitectureView.jsx:387` | `worker` |
| 224 | `ui/src/components/ArchitectureView.jsx:451` | `blocked` |
| 225 | `ui/src/components/ArchitectureView.jsx:579` | `Claude Code` |

## 历史原文与引语

保留基准实验报告原文和知识库中的直接引语。部分历史原文本身含中英混写，这里把它作为冻结文本记录，并未认定为当前文案写法。

| 编号 | 位置 | 命中内容 |
|---:|---|---|
| 024 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:14` | `GNU Autotools` |
| 025 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:19` | `Unix socket` |
| 026 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:33` | `findings` |
| 027 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:35` | `findings` |
| 028 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:39` | `findings` |
| 029 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:39` | `blocked` |
| 030 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:40` | `findings` |
| 031 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:42` | `HYP-TLS-001 counterevidence` |
| 032 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:105` | `findings` |
| 033 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:105` | `blocked` |
| 034 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:107` | `confidence high` |
| 035 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:127` | `IPv6 CIDR` |
| 036 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:136` | `shallow clone` |
| 037 | `benchmark/2026-11-17/full-results/mygoldmine/pure-ftpd/audit-report.md:137` | `CIDR fail-closed` |
| 038 | `benchmark/2026-11-17/full-results/mygoldmine-clean/libcoap/audit-report.md:13` | `Jev triage` |
| 039 | `benchmark/2026-11-17/full-results/mygoldmine-clean/libcoap/audit-report.md:18` | `OSCORE Appendix B` |
| 040 | `benchmark/2026-11-17/full-results/mygoldmine-clean/libcoap/audit-report.md:23` | `RFC8613 Appendix B` |
| 041 | `benchmark/2026-11-17/full-results/mygoldmine-clean/libcoap/audit-report.md:47` | `WebSocket Close` |
| 042 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:1` | `sol MQTT Broker` |
| 043 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:60` | `SUBSCRIBE topic` |
| 044 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:65` | `PUBLISH topic` |
| 045 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:69` | `SOL-001CONNECT client_id` |
| 046 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:169` | `SOL-008SUBSCRIBE topic` |
| 047 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:225` | `SOL-013PUBLISH topic` |
| 048 | `benchmark/2026-11-17/full-results/mygoldmine-clean/sol/audit-report.md:247` | `worker` |
| 049 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:5` | `Fix for` |
| 050 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:12` | `WebRTC RTCPeerConnection` |
| 051 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:30` | `Jev infra profile` |
| 052 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:34` | `schema` |
| 053 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:49` | `TLSE-2026-0001 tls_stun_parse` |
| 054 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:95` | `STUN Binding Request` |
| 055 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:96` | `magic cookie` |
| 056 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:113` | `BIT STRING` |
| 057 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:126` | `BIT STRING` |
| 058 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:164` | `BIT STRING` |
| 059 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:179` | `TLSE-2026-0003 tls_import_context` |
| 060 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:220` | `TLSE-2026-0004 tls_import_context` |
| 061 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:241` | `TLSE-2026-0005 TLS_REEXPORTABLE` |
| 062 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:265` | `TLSE-2026-0006 tls_parse_verify_request` |
| 063 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:265` | `DTLS HelloVerifyRequest` |
| 064 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:319` | `worker` |
| 065 | `benchmark/2026-11-17/full-results/mygoldmine-clean/tlse/audit-report.md:348` | `Claude API` |
| 092 | `knowledge/false-positives/README.md:34` | `Reads pass through untouched` |
| 093 | `knowledge/false-positives/README.md:34` | `files outside it are allowed` |
| 096 | `knowledge/false-positives/README.md:43` | `trusted` |
| 104 | `knowledge/false-positives/README.md:49` | `not a security boundary` |
| 106 | `knowledge/projects/deepseek-harness.md:51` | `Reads pass through untouched` |
| 107 | `knowledge/projects/deepseek-harness.md:51` | `files outside it are allowed` |

## 公式记号

均来自同一份论文材料中的数学表达，扫描把排版命令和变量拆成了英语短语。

| 编号 | 位置 | 命中内容 |
|---:|---|---|
| 066 | `docs/paper-materials/rsi.md:98` | `mathcal U_e` |
| 067 | `docs/paper-materials/rsi.md:99` | `mathcal A` |
| 068 | `docs/paper-materials/rsi.md:99` | `mathcal A` |
| 069 | `docs/paper-materials/rsi.md:100` | `mathcal R_e` |
| 070 | `docs/paper-materials/rsi.md:100` | `mathcal U_e` |
| 071 | `docs/paper-materials/rsi.md:100` | `mathcal A` |
| 072 | `docs/paper-materials/rsi.md:101` | `mathcal Q_e` |
| 073 | `docs/paper-materials/rsi.md:102` | `mathcal V_e` |
| 074 | `docs/paper-materials/rsi.md:123` | `mathcal O_` |
| 075 | `docs/paper-materials/rsi.md:133` | `mathcal U_e` |
| 076 | `docs/paper-materials/rsi.md:133` | `mathcal A` |
| 077 | `docs/paper-materials/rsi.md:133` | `mathcal R_e` |
| 078 | `docs/paper-materials/rsi.md:146` | `leq G_J` |
| 079 | `docs/paper-materials/rsi.md:163` | `mathcal C_` |
| 080 | `docs/paper-materials/rsi.md:191` | `leq T` |
| 081 | `docs/paper-materials/rsi.md:201` | `mathcal F` |
| 082 | `docs/paper-materials/rsi.md:201` | `mathcal F` |
| 083 | `docs/paper-materials/rsi.md:213` | `leq C` |
| 084 | `docs/paper-materials/rsi.md:242` | `mathcal H_t` |
| 085 | `docs/paper-materials/rsi.md:256` | `mathcal A_` |
| 086 | `docs/paper-materials/rsi.md:264` | `Delta V` |
| 087 | `docs/paper-materials/rsi.md:264` | `Delta f` |
| 088 | `docs/paper-materials/rsi.md:264` | `Delta g` |

## 技术标识

保留命令参数、脚本或目录名称、程序语句、数据字段和枚举。代码与同一行的中文说明被合并为一个扫描单元时，合法技术名称仍可能被计入。

| 编号 | 位置 | 命中内容 |
|---:|---|---|
| 124 | `run.sh:31` | `timeout SECONDS` |
| 125 | `run.sh:40` | `env-agent MODE` |
| 126 | `run.sh:41` | `env-agent-timeout SEC` |
| 127 | `run.sh:42` | `env-agent-rounds N` |
| 128 | `run.sh:43` | `env-timeout SEC` |
| 129 | `run.sh:45` | `verify` |
| 130 | `run.sh:46` | `verify` |
| 131 | `run.sh:49` | `env-model MODEL` |
| 132 | `run.sh:50` | `visual-model MODEL` |
| 133 | `run.sh:51` | `judge` |
| 134 | `run.sh:58` | `redteam-max N` |
| 135 | `run.sh:59` | `redteam-model M` |
| 136 | `run.sh:132` | `judge` |
| 137 | `run.sh:132` | `judge` |
| 138 | `scripts/audit/check_orchestration.py:90` | `blocked` |
| 139 | `scripts/audit/coverage_ledger.py:15` | `blocked` |
| 141 | `scripts/clean.sh:11` | `run` |
| 142 | `scripts/mine/durable_recovery.py:951` | `run` |
| 143 | `scripts/mine/mine_one.sh:32` | `timeout SECONDS` |
| 144 | `scripts/mine/mine_one.sh:293` | `run` |
| 145 | `scripts/mine/mine_one.sh:606` | `stage orchestrator` |
| 146 | `scripts/mine/mine_one.sh:644` | `artifacts` |
| 147 | `scripts/mine/mine_one_docker.sh:29` | `timeout SECONDS` |
| 148 | `scripts/mine/mine_one_docker.sh:287` | `docker cp` |
| 149 | `scripts/mine/overnight.sh:46` | `timeout SECONDS` |
| 150 | `scripts/mine/parallel_mine.sh:37` | `timeout SECONDS` |
| 151 | `scripts/redteam/agent.py:123` | `input contract` |
| 152 | `scripts/redteam/blue_handoff.py:142` | `pending` |
| 153 | `scripts/redteam/blue_handoff.py:145` | `pending` |
| 154 | `scripts/redteam/blue_handoff.py:151` | `pending` |
| 155 | `scripts/redteam/build_lab.py:264` | `judge` |
| 156 | `scripts/redteam/build_lab.py:265` | `lab` |
| 157 | `scripts/redteam/phase5_redteam.sh:27` | `max N` |
| 158 | `scripts/redteam/phase5_redteam.sh:31` | `model MODEL` |
| 159 | `scripts/redteam/phase5_redteam.sh:35` | `agent-timeout SEC` |
| 160 | `scripts/runner/build_runner.sh:35` | `run` |
| 161 | `scripts/runner/build_runner.sh:67` | `hash python3` |
| 162 | `scripts/runner/build_runner.sh:129` | `hash docker` |
| 163 | `scripts/runner/build_runner.sh:152` | `docker image tag` |
| 164 | `scripts/stages/claude_connection.py:33` | `python3 claude_connection` |
| 165 | `scripts/stages/claude_connection.py:33` | `py MODEL CLAUDE` |
| 177 | `scripts/stages/submission.py:17` | `verify` |
| 178 | `scripts/stages/submission.py:17` | `lab` |
| 179 | `scripts/stages/submission.py:17` | `judge` |
| 182 | `scripts/stages/submission.py:18` | `artifact` |
| 183 | `scripts/stages/submission.py:18` | `artifacts` |
| 184 | `scripts/stages/submission.py:18` | `artifact` |
| 187 | `scripts/stages/submission.py:308` | `confirmed` |
| 188 | `scripts/stages/submission.py:308` | `rejected` |
| 189 | `scripts/stages/submission.py:308` | `blocked` |
| 190 | `scripts/stages/submission.py:308` | `inconclusive` |
| 195 | `scripts/stages/submission.py:310` | `blocked` |
| 196 | `scripts/stages/submission.py:310` | `inconclusive` |
| 197 | `scripts/stages/submission.py:381` | `artifact` |
| 198 | `scripts/stages/submission.py:444` | `provenance` |
| 199 | `scripts/stages/submission.py:500` | `unknown` |
| 200 | `scripts/stages/submission_feedback.py:28` | `unknown` |
| 201 | `scripts/stages/submission_feedback.py:35` | `verify` |
| 202 | `scripts/stages/submission_feedback.py:36` | `blocked` |
| 203 | `scripts/stages/submission_feedback.py:39` | `findings` |
| 204 | `scripts/stages/submission_feedback.py:65` | `blocked` |
| 205 | `scripts/stages/submission_feedback.py:121` | `artifacts` |
| 206 | `scripts/stages/submission_feedback.py:125` | `lab` |
| 208 | `scripts/verify/parallel.py:53` | `artifact` |
| 209 | `scripts/verify/phase4_verify_agent.sh:45` | `max N` |
| 210 | `scripts/verify/phase4_verify_agent.sh:47` | `jobs N` |
| 211 | `scripts/verify/phase4_verify_agent.sh:179` | `finding_id then` |
| 212 | `scripts/verify/phase4_verify_agent.sh:179` | `null then` |
| 213 | `scripts/workflow/delivery_contract.py:122` | `verify` |

## 改写后仍需保留的技术措辞

| 位置 | 命中内容 | 人工判断 |
|---|---|---|
| `knowledge/projects/deepseek-harness.md:89` | `git spawn` | 原段保留的进程调用术语 |
| `ui/src/components/ArchitectureView.jsx:387` | `Go cgo` | 架构说明中的语言和组件名称 |
| `ui/src/components/ArchitectureView.jsx:387` | `Python C` | 架构说明中的语言和组件名称 |


## 后续清理

在加入本地分支浏览的同一轮中，按现有基线复扫并清理六处候选。调整了界面上两处语言扩展的写法、知识说明中的子进程措辞，以及三处分隔表达式和用户错误说明的位置。未改历史报告、直接引语、公式、基线或扫描规则。

两版扫描仍会报告技术标识和保留的历史材料。当前相对原基线有 145 条候选，快速检查在表达步骤仍返回失败。
