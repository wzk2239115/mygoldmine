# 全仓未通过检查明细

基线提交：`02db256cf4a24474eaef1fbe71cee174d9784cb4`。当前版为此提交加本会话未提交修改。两版使用同一台 macOS 主机和同一个隔离 Python 环境。只运行测试替身，没有执行真实 DEEP-POC 或漏洞复现。

以下原始表格记录 2026-12-08 的结果；2026-12-09 的修复与剩余项见文末。原始表格中的每个条目均在当时的基线中失败，没有观察到新增失败测试。相同失败只能排除已观察到的新增失败，不能证明其深层原因已经全部定位；没有充分证据的条目明确保留“尚未定位”。

## Python 测试

最终完整运行：619 项通过、76 项失败、7 项跳过。基线首次完整运行：578 项通过、91 项失败、7 项跳过。

| 具体测试 | 错误原因 | 与本轮修改的关系 |
|---|---|---|
| `tests.test_agentic_propose.test_post_validation_uses_claude_code_to_write_markdown` | 测试替身包装脚本以非零状态退出；异常未附明确原因，深层原因尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_audit_orchestration_check.test_current_orchestrator_contract_has_cross_domain_wave_rules` | 编排说明未满足“每波全部返回后再合并”检查，返回 `orchestrator.wait_all`。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_audit_orchestration_check.test_audit_is_advisory_and_does_not_fail_on_soft_diversity_findings` | 命令统计到两条检查结果，旧断言要求只有一条；与现有编排说明检查不一致。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_audit_skill_wiring.test_orchestrator_references_new_audit_skills_and_filter` | 编排说明缺少旧断言要求的技能名称后缀筛选原句。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_blue_parallel.test_parallel_limit_and_isolated_results[None-4]` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_blue_parallel.test_parallel_limit_and_isolated_results[2-2]` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_blue_parallel.test_parallel_limit_and_isolated_results[1-1]` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_blue_parallel.test_default_runs_ten_candidates_at_once` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_blue_parallel.test_running_batch_keeps_startup_script_snapshot` | 测试等待的启动标记文件未生成，无法检查脚本快照；同组包装脚本有路径解析失败。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_durable_recovery.test_custom_prompt_reaches_container_without_exposing_auth` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_durable_recovery.test_default_entrypoint_automatically_recovers_after_native_idle_timeout` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_environment_waiting.test_agent_exit_waits_for_owned_build_then_runs_acceptance_only[True-0]` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_environment_waiting.test_agent_exit_waits_for_owned_build_then_runs_acceptance_only[False-0]` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_environment_waiting.test_agent_exit_waits_for_owned_build_then_runs_acceptance_only[True-7]` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_environment_waiting.test_source_only_mode_does_not_download_rust_toolchain` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_flow_worker.test_flow_verify_confirmed_moves_to_reproduce` | 合成验证流程后状态仍为初筛，未进入测试预期的待验证状态；内部触发条件尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_flow_worker.test_flow_verify_rejected_closes_finding` | 合成验证流程后状态仍为初筛，未变为已关闭；内部触发条件尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_flow_worker.test_flow_blocked_is_not_retried_after_max_attempts` | 测试预期的调用标记文件没有生成；合成子流程未被调用，内部触发条件尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_flow_worker.test_flow_redteam_approved_calls_build_state` | 只运行合成替身的流程保留受阻状态，未得到测试预期的审核通过；具体受阻条件尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_retries_share_deadline_and_have_independent_stderr` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_previous_attempt_429_does_not_trigger_another_retry` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_idle_exit_125_is_timeout` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_model_idle_resumes_from_disk_within_shared_budget` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_invalid_report_is_not_complete_or_successful` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_valid_report_distinguishes_success_and_partial[success-0-success]` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_valid_report_distinguishes_success_and_partial[partial-7-partial]` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_successful_recovery_returns_to_phase4` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_quality_failure_does_not_auto_verify` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_batch_rejects_files_when_quality_completion_is_false` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mine_reliability.test_batch_treats_125_as_timeout_without_retry` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mining_driver.test_run_sh_executes_project_driver_in_main_pipeline` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_mining_driver.test_parallel_mine_executes_shared_driver_in_batch_pipeline` | 原有行为断言未满足；基线同样失败，深层原因尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase0_env_agent.test_phase0_agent_runs_first_and_uses_its_environment` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase0_env_agent.test_phase0_uses_baseline_fallback_when_agent_breaks_image` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase0_env_agent.test_phase0_auto_still_runs_agent_when_baseline_could_be_ready` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase0_env_agent.test_phase0_reports_missing_prerequisites_at_runtime` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase0_env_agent.test_phase0_agent_off_runs_only_deterministic_fallback` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase0_env_agent.test_phase0_snapshots_capabilities_without_promoting_partial` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_invokes_verify_agent_and_real_runner` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_missing_claude_exits_4_without_confirmed_output` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_missing_harness_is_not_confirmed` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_supports_vulnerabilities_and_records_malformed` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_finding_filter_and_identity_are_recorded` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_persists_full_candidate_disposition` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_autonomous_drain_and_bounded_retry` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_phase4_retry_uses_previous_failure_to_recover_automatically` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase4_verify_agent.test_failed_agent_cannot_confirm_from_partial_report` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase5_redteam.test_wrapper_filters_caps_and_preserves_batch_statuses` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase5_redteam.test_wrapper_reads_vulnerabilities_and_uses_default_severity` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase5_redteam.test_wrapper_no_matching_findings_writes_summary_without_batch` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase5_redteam.test_wrapper_finding_id_filter_selects_only_requested_candidate` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase5_redteam.test_wrapper_all_candidates_blocked_is_not_completed` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_phase5_redteam.test_wrapper_skips_unconfirmed_blue_findings_without_starting_batch` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_pipeline_blockers.test_blue_all_blocked_is_not_completed` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_producer_contract.test_visual_provenance_is_frozen_with_bitmap` | 旧测试设计文件只有候选编号，缺少现行契约要求的 `mechanism` 对象，交付被要求修正。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_project_admission.test_global_limit_fifo_and_release` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_project_admission.test_simultaneous_requests_never_over_admit` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_project_admission.test_deployment_existing_workflows_occupy_slots` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_project_admission.test_limit_reload_releases_waiting_project` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_runner_tools.test_runner_build_dry_run_does_not_require_docker` | 系统 Bash 对空数组展开报未绑定变量，构建的只读检查提前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_sandbox.test_verify_reuses_persistent_workspace_without_docker_run` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_sandbox.test_verify_rejects_networked_sandbox_for_offline_mode` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_sandbox.test_sandbox_start_preserves_source_boundary_and_writes_no_credentials` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_sandbox.test_prepared_entrypoint_preserves_workspace_edits` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_sandbox.test_start_rejects_unprepared_existing_sandbox` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_sandbox.test_failed_copy_does_not_publish_ready_state` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_skillopt_env_build.test_build_env_agent_wrapper_uses_candidate_skill` | 原有行为断言未满足；基线同样失败，深层原因尚未进一步定位。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_stage_long_tasks.test_stage_image_build_survives_launcher_and_is_deduplicated` | 测试任务登记后被标为失败而非完成；相关进程身份检查依赖 Linux `/proc`。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_stage_models.test_model_flags_reach_supervisor_after_cli_parsing` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_text_to_image_policy.test_delivery_rejects_svg_and_renamed_svg_accepts_model_receipt` | 旧测试设计文件只有候选编号，缺少现行契约要求的 `mechanism` 对象，交付被要求修正。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_visual_report.test_invalid_audit_report_exits_3` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_visual_report.test_agentic_scene_path_preferred_when_claude_exists` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_visual_report.test_agentic_failure_falls_back_to_image_renderer` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_visual_report.test_image_failure_is_blocked_and_honest_without_fake_images` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_visual_report.test_partial_scene_generation_reports_missing_ids` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |
| `tests.test_visual_report.test_max_limits_attempted_scenes_but_still_reports_all_missing` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 | 基线同样失败；未观察到本轮新增失败 |

## 界面契约测试

当前与基线均为 184 项通过、31 项失败。

| 具体测试 | 错误原因 | 与本轮修改的关系 |
|---|---|---|
| 发起进程退出后任务继续运行，重复登记仍是同一进程 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 实际超时会停止任务及子进程，不伪造成功 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 非零退出与进程身份不匹配均不算完成 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 环境构建重复请求接管当前任务，真实退出码10作为部分可用结果保留 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 超时清理另建进程组且忽略终止信号的后代 | 测试子进程未生成预期标记文件；进程树清理实现依赖 Linux `/proc`。 | 基线同样失败；未观察到本轮新增失败 |
| 持续模式显式交给控制器，完整轮数排除节点重跑和失败流程 | 合成流程统计到零轮而非一轮，流程状态与断言不符；基线同样失败。 | 基线同样失败；未观察到本轮新增失败 |
| 展示正式归因、按实际候选记录区分发布及当前启用状态 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 外部及符号链接证据不可读取，预览截断长单行文件 | 合法证据也被判为不可读取，结果数组与预期不符；受临时路径及附件读取环境限制。 | 基线同样失败；未观察到本轮新增失败 |
| 报告按阶段列出，按清单编号读取，拒绝任意路径 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 长文件限量预览，读取前替换为链接会被拒绝 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 独立重跑隔离产物、拒绝并发并保留原始输入 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| POC 验证重跑进程正常退出但候选全部受阻时保留受阻状态 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 第六阶段允许部分或全部成员缺交付，并保留每个成员状态 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 六名审核成员五份交付继续，缺失成员不能保留通过状态 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 全部缺失也进入学习；损坏回执只隔离该成员；只读检查不改历史 | 合成交付成员没有被识别为有效，交付数量与断言不符；目录规范化与回执条件仍需在 Linux 环境复核。 | 基线同样失败；未观察到本轮新增失败 |
| 选择清单成员缺少汇总记录也单独登记；目录越界不交接 | 合成交付成员没有被识别为有效，交付数量与断言不符；目录规范化与回执条件仍需在 Linux 环境复核。 | 基线同样失败；未观察到本轮新增失败 |
| 13 个成员中 10 个有效交付继续，缺少交付的 3 个成员在界面标记 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 本地导入登记当前目录并调用完整审计主流程 | macOS 临时目录存在 `/var` 与 `/private/var` 的路径别名，实际规范路径与测试原始路径不相等。 | 基线同样失败；未观察到本轮新增失败 |
| 服务器目录浏览只列出可见子目录并支持返回上一级 | macOS 临时目录存在 `/var` 与 `/private/var` 的路径别名，实际规范路径与测试原始路径不相等。 | 基线同样失败；未观察到本轮新增失败 |
| DEEP-POC 执行节点重跑按候选并行并隔离产物，不自动启动审核 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 页面模式06结束后无完整成功证据时跳过07并自动启动08 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 页面模式完整成功证据衔接06到07再到08 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| DEEP-POC 场景重跑使用本轮候选和 DEEP-POC 模型，隔离产物、区分受阻，不启动后续阶段 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 无人值守04自动传递全部确认候选到05，受阻后自动交给08 | 任务状态或退出码未达到测试预期；任务身份与存活检查依赖 Linux `/proc`，本机无法完整验证。 | 基线同样失败；未观察到本轮新增失败 |
| 任意模型 Markdown 的图片、引用链接和嵌套章节自动收集，原文不变 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 缺失附件、越界路径和符号链接明确拒绝 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 只按正式清单选择报告，诊断和历史副本仍归档但不误作正式结果验收 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 正式报告缺少脚本不能被诊断副本或目录过滤掩盖 | 临时目录的路径别名触发符号链接拒绝，测试未到达预期的附件缺失或重复编号分支。 | 基线同样失败；未观察到本轮新增失败 |
| 正式候选缺报告、身份冲突、清单路径越界和重复编号均拒绝 | 临时目录的路径别名触发符号链接拒绝，测试未到达预期的附件缺失或重复编号分支。 | 基线同样失败；未观察到本轮新增失败 |
| 单独整理核验报告，不包含其他候选章节 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |
| 视觉接口选择最近完成批次，不混用旧图，不受未完成批次影响 | 读取附件时依赖 `/proc/self/fd`，本机没有该目录；因此未到达预期附件检查。 | 基线同样失败；未观察到本轮新增失败 |

## 跳过和未执行

| 具体检查 | 原因 |
|---|---|
| `tests.test_report_contract.test_miner_exit_and_metadata_follow_report_quality[report0-0]` | 本机缺少 GNU 超时及路径解析工具。 |
| `tests.test_report_contract.test_miner_exit_and_metadata_follow_report_quality[report1-2]` | 本机缺少 GNU 超时及路径解析工具。 |
| `tests.test_report_contract.test_miner_exit_and_metadata_follow_report_quality[report2-2]` | 本机缺少 GNU 超时及路径解析工具。 |
| `tests.test_runtime_paths.test_live_migration_preserves_open_files_locks_and_legacy_access` | 原子目录交换依赖 Linux 系统调用 `renameat2`，本机不支持 |
| `tests.test_runtime_paths.test_migration_does_not_overwrite_or_lose_legacy_files` | 原子目录交换依赖 Linux 系统调用 `renameat2`，本机不支持 |
| `tests.test_skillopt_env_build.test_adapter_imports_with_skillopt` | 当前测试环境未安装固定检出的 SkillOpt 包。 |
| `tests.test_skillopt_env_build.test_adapter_rollout_with_existing_manifest` | 当前测试环境未安装固定检出的 SkillOpt 包。 |
| 版本库验证 | 本地没有 `rsi/stages` 目录，原快速检查的条件分支未执行；不能记为通过。 |
| 完整界面系统测试 | 两版构建均通过，但本地看板没有审计项目，读取项目运行编号时出现 `TypeError`，后续完整界面断言未执行。 |

## 静态检查和表达检查

静态检查的七处未通过均来自未修改的 `scripts/mine/durable_recovery.py`，错误类型为 `E501`，位置为第 143、159、181、399、401、850、951 行。原始快速检查在此退出；已独立运行全部后续步骤，没有把提前退出当成后续检查通过。

表达检查在基线已有 1,079 条相对表达基线新增的候选。本轮代码另引入 34 条候选，逐项复核均为 Python 语法组合或产品名，例如抛出异常的语法，并非新增中英混写正文。没有重写表达基线以隐藏候选。扫描器仍返回失败，两个原有不可解码文件仍未纳入文本扫描。

## 已修复或确认恢复

开发测试依赖补充 `requests` 后，缓存图片测试在当前版与基线均通过；它原先在导入阶段失败，不是模型绘图或真实网络测试。上次修复的学习交付路径帮助函数使以下基线失败恢复通过：

- `tests.test_audit_skill_updates.test_accepted_learning_updates_both_scopes_without_evaluation_suite`
- `tests.test_audit_skill_updates.test_update_same_name_preserves_other_skills_and_frozen_round`
- `tests.test_audit_skill_updates.test_unaccepted_learning_does_not_activate_and_rollback_supported`
- `tests.test_audit_skill_updates.test_only_explicit_learning_requests_are_adopted`
- `tests.test_audit_skill_updates.test_retry_learning_publishes_current_requests_before_return`
- `tests.test_rsi_skill_handoff.test_stage_two_index_points_to_existing_immutable_versions`
- `tests.test_rsi_skill_handoff.test_learner_index_is_bounded_and_reads_only_named_section`
- `tests.test_rsi_skill_handoff.test_bad_later_proposal_does_not_publish_earlier_one`
- `tests.test_rsi_skill_handoff.test_multiple_proposals_replace_active_pointer_once`
- `tests.test_rsi_skill_handoff.test_learner_mcp_exposes_bounded_skill_reads`
- `tests.test_rsi_skill_handoff.test_learner_reads_workflow_snapshot_after_concurrent_publication`
- `tests.test_rsi_skill_handoff.test_concurrent_same_name_update_is_skipped_without_losing_other_proposals`
- `tests.test_rsi_skill_handoff.test_concurrent_different_name_keeps_direct_adoption`
- `tests.test_stage_tools.test_domain_submission_generates_bound_artifact[learner-data4-rsi/learning-result.json]`
- `tests.test_text_to_image_policy.test_image_api_cache_hit_writes_matching_generation_receipt`


## 2026-12-09：按共同原因继续修复

未更改产品验收阈值、权限、表达基线或跳过标记。只运行测试替身与静态检查，没有运行真实 DEEP-POC 或漏洞复现。此前测试依赖的临时环境已不存在，本轮按现有开发依赖重新创建隔离环境。

| 分组 | 修复前失败 | 修复后失败 | 处理与剩余原因 |
|---|---:|---:|---|
| Python 编排说明一致性 | 3 | 0 | 旧断言要求按技能后缀筛选与全部等待，现有说明要求实际加载、受阻登记和限时收集；同步只读检查，新增三项删除关键要求即失败的测试 |
| Python 图片附件测试数据 | 2 | 0 | 补齐既有非空设计字段；失败样本与成功样本分开，明确验证残留 SVG 仍被拒绝；未修改附件契约 |
| 其他 Python 用例 | 71 | 71 | 涉及自动执行的包装脚本、Linux 进程身份及下述原有失败，仅归因，未修改执行能力 |
| 界面报告读取、路径测试数据及统计字段 | 19 | 0 | 文件描述符查询增加 macOS 实现；临时目录使用真实路径；区分当前循环轮数与历史完整轮数；新增父目录替换为外部链接的拒绝测试 |
| 界面任务进程与自动执行 | 12 | 12 | Linux 进程身份、任务状态与下游衔接失败；未扩展执行或重试能力 |
| 代码规范长行 | 7 | 0 | 仅调整换行，调整前后抽象语法树相同 |
| 完整界面系统测试 | 1 | 1 | 当前看板无项目与审计批次；原空对象异常改为明确前置条件错误，后续断言仍保留且未执行 |

表达检查修复 Python 语句语法误报后，当前相对原基线新增候选为 568 条；没有重建基线，不能宣称文案检查通过。剩余候选包含产品名、旧文案和待人工判断内容，不宜自动替换整仓技术名称。两个原有不可解码文件仍明确未纳入扫描。

全目录严格资源检查通过：105 项技能、1901 个文件、0 项缺失引用。独立执行了快速检查提前退出后的全部可执行检查：完整 Python 测试、完整界面契约测试、24 个脚本语法检查、运行镜像依赖清单校验、数据集清单校验。版本目录 `rsi/stages` 不存在，因此实例版本存储检查未执行；技能版本完整性由确定性单元测试覆盖，不能替代不存在的运行实例检查。

完整界面系统测试构建通过，但在空看板前置条件处失败；没有补造真实审计状态来使其通过。技能架构页专项浏览器检查独立通过，不代表完整系统测试通过。报告读取的 macOS 支持与依赖已同步到系统架构说明及界面说明；后台任务的 Linux 平台要求保持不变。

必要外部条件：完整系统测试需要隔离、已登记的项目与审计批次数据；任务身份测试需要支持既有 `/proc` 语义的 Linux 环境，部分脚本另需 GNU 路径工具及相应 Bash 行为。原有七项跳过涉及 GNU 工具、Linux 文件系统接口及未安装的技能优化包；没有将跳过项计为通过。真实技能回归还需要可核验的固定模型版本，详见模型身份记录。

最终完整 Python 检查：629 项通过、71 项失败、7 项跳过；完整界面契约检查：204 项通过、12 项失败。

### 本轮仍失败的 Python 用例

以下用例均见上一轮失败清单；本轮未发现新增失败身份。错误表现可能受平台与执行次序影响，未定位的内部原因不作确定结论。

| 具体测试 | 本轮原因或已知限制 |
|---|---|
| `tests.test_agentic_propose.test_post_validation_uses_claude_code_to_write_markdown` | 测试替身包装脚本以非零状态退出；异常未附明确原因，深层原因尚未进一步定位。 |
| `tests.test_blue_parallel.test_parallel_limit_and_isolated_results[None-4]` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_blue_parallel.test_parallel_limit_and_isolated_results[2-2]` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_blue_parallel.test_parallel_limit_and_isolated_results[1-1]` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_blue_parallel.test_default_runs_ten_candidates_at_once` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_blue_parallel.test_running_batch_keeps_startup_script_snapshot` | 测试等待的启动标记文件未生成，无法检查脚本快照；同组包装脚本有路径解析失败。 |
| `tests.test_durable_recovery.test_custom_prompt_reaches_container_without_exposing_auth` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_durable_recovery.test_default_entrypoint_automatically_recovers_after_native_idle_timeout` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_environment_waiting.test_agent_exit_waits_for_owned_build_then_runs_acceptance_only[True-0]` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_environment_waiting.test_agent_exit_waits_for_owned_build_then_runs_acceptance_only[False-0]` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_environment_waiting.test_agent_exit_waits_for_owned_build_then_runs_acceptance_only[True-7]` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_environment_waiting.test_source_only_mode_does_not_download_rust_toolchain` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_flow_worker.test_flow_verify_confirmed_moves_to_reproduce` | 合成验证流程后状态仍为初筛，未进入测试预期的待验证状态；内部触发条件尚未进一步定位。 |
| `tests.test_flow_worker.test_flow_verify_rejected_closes_finding` | 合成验证流程后状态仍为初筛，未变为已关闭；内部触发条件尚未进一步定位。 |
| `tests.test_flow_worker.test_flow_blocked_is_not_retried_after_max_attempts` | 测试预期的调用标记文件没有生成；合成子流程未被调用，内部触发条件尚未进一步定位。 |
| `tests.test_flow_worker.test_flow_redteam_approved_calls_build_state` | 只运行合成替身的流程保留受阻状态，未得到测试预期的审核通过；具体受阻条件尚未进一步定位。 |
| `tests.test_mine_reliability.test_retries_share_deadline_and_have_independent_stderr` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_previous_attempt_429_does_not_trigger_another_retry` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_idle_exit_125_is_timeout` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_model_idle_resumes_from_disk_within_shared_budget` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_invalid_report_is_not_complete_or_successful` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_valid_report_distinguishes_success_and_partial[success-0-success]` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_valid_report_distinguishes_success_and_partial[partial-7-partial]` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_successful_recovery_returns_to_phase4` | 包装脚本输出无法按 UTF-8 解码，测试读取输出时失败；本轮未修改该自动执行脚本，底层输出来源尚未定位。 |
| `tests.test_mine_reliability.test_quality_failure_does_not_auto_verify` | 包装脚本输出无法按 UTF-8 解码，测试读取输出时失败；本轮未修改该自动执行脚本，底层输出来源尚未定位。 |
| `tests.test_mine_reliability.test_batch_rejects_files_when_quality_completion_is_false` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mine_reliability.test_batch_treats_125_as_timeout_without_retry` | 合成重试测试提前结束，退出码或调用次数不符合断言；未定位到新的技能检查代码。 |
| `tests.test_mining_driver.test_run_sh_executes_project_driver_in_main_pipeline` | 包装脚本输出无法按 UTF-8 解码，测试读取输出时失败；本轮未修改该自动执行脚本，底层输出来源尚未定位。 |
| `tests.test_mining_driver.test_parallel_mine_executes_shared_driver_in_batch_pipeline` | 原有行为断言未满足；基线同样失败，深层原因尚未进一步定位。 |
| `tests.test_phase0_env_agent.test_phase0_agent_runs_first_and_uses_its_environment` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase0_env_agent.test_phase0_uses_baseline_fallback_when_agent_breaks_image` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase0_env_agent.test_phase0_auto_still_runs_agent_when_baseline_could_be_ready` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase0_env_agent.test_phase0_reports_missing_prerequisites_at_runtime` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase0_env_agent.test_phase0_agent_off_runs_only_deterministic_fallback` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase0_env_agent.test_phase0_snapshots_capabilities_without_promoting_partial` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_invokes_verify_agent_and_real_runner` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_missing_claude_exits_4_without_confirmed_output` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_missing_harness_is_not_confirmed` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_supports_vulnerabilities_and_records_malformed` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_finding_filter_and_identity_are_recorded` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_persists_full_candidate_disposition` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_autonomous_drain_and_bounded_retry` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_phase4_retry_uses_previous_failure_to_recover_automatically` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase4_verify_agent.test_failed_agent_cannot_confirm_from_partial_report` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_phase5_redteam.test_wrapper_filters_caps_and_preserves_batch_statuses` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_phase5_redteam.test_wrapper_reads_vulnerabilities_and_uses_default_severity` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_phase5_redteam.test_wrapper_no_matching_findings_writes_summary_without_batch` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_phase5_redteam.test_wrapper_finding_id_filter_selects_only_requested_candidate` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_phase5_redteam.test_wrapper_all_candidates_blocked_is_not_completed` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_phase5_redteam.test_wrapper_skips_unconfirmed_blue_findings_without_starting_batch` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_pipeline_blockers.test_blue_all_blocked_is_not_completed` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_project_admission.test_global_limit_fifo_and_release` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 |
| `tests.test_project_admission.test_simultaneous_requests_never_over_admit` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 |
| `tests.test_project_admission.test_deployment_existing_workflows_occupy_slots` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 |
| `tests.test_project_admission.test_limit_reload_releases_waiting_project` | 进程身份依赖 Linux `/proc`，在本机无法确认占用者，队列与并发计数不符合断言。 |
| `tests.test_runner_tools.test_runner_build_dry_run_does_not_require_docker` | 系统 Bash 对空数组展开报未绑定变量，构建的只读检查提前退出。 |
| `tests.test_sandbox.test_verify_reuses_persistent_workspace_without_docker_run` | 包装脚本输出无法按 UTF-8 解码，测试读取输出时失败；本轮未修改该自动执行脚本，底层输出来源尚未定位。 |
| `tests.test_sandbox.test_verify_rejects_networked_sandbox_for_offline_mode` | 包装脚本输出无法按 UTF-8 解码，测试读取输出时失败；本轮未修改该自动执行脚本，底层输出来源尚未定位。 |
| `tests.test_sandbox.test_sandbox_start_preserves_source_boundary_and_writes_no_credentials` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_sandbox.test_prepared_entrypoint_preserves_workspace_edits` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_sandbox.test_start_rejects_unprepared_existing_sandbox` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_sandbox.test_failed_copy_does_not_publish_ready_state` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_skillopt_env_build.test_build_env_agent_wrapper_uses_candidate_skill` | 原有行为断言未满足；基线同样失败，深层原因尚未进一步定位。 |
| `tests.test_stage_long_tasks.test_stage_image_build_survives_launcher_and_is_deduplicated` | 测试任务登记后被标为失败而非完成；相关进程身份检查依赖 Linux `/proc`。 |
| `tests.test_stage_models.test_model_flags_reach_supervisor_after_cli_parsing` | 包装脚本把测试目录解析为空，报源码或产物目录不存在；需要兼容 GNU 路径解析行为的环境。 |
| `tests.test_visual_report.test_invalid_audit_report_exits_3` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_visual_report.test_agentic_scene_path_preferred_when_claude_exists` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_visual_report.test_agentic_failure_falls_back_to_image_renderer` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_visual_report.test_image_failure_is_blocked_and_honest_without_fake_images` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_visual_report.test_partial_scene_generation_reports_missing_ids` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |
| `tests.test_visual_report.test_max_limits_attempted_scenes_but_still_reports_all_missing` | 系统路径解析命令不支持 GNU 参数（`-m` 或 `-e`），包装脚本在业务测试前退出。 |

### 本轮仍失败的界面契约用例

| 具体测试 | 原因与处理范围 |
|---|---|
| 发起进程退出后任务继续运行，重复登记仍是同一进程 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 实际超时会停止任务及子进程，不伪造成功 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 非零退出与进程身份不匹配均不算完成 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 环境构建重复请求接管当前任务，真实退出码10作为部分可用结果保留 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 超时清理另建进程组且忽略终止信号的后代 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 独立重跑隔离产物、拒绝并发并保留原始输入 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| POC 验证重跑进程正常退出但候选全部受阻时保留受阻状态 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| DEEP-POC 执行节点重跑按候选并行并隔离产物，不自动启动审核 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 页面模式06结束后无完整成功证据时跳过07并自动启动08 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 页面模式完整成功证据衔接06到07再到08 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| DEEP-POC 场景重跑使用本轮候选和 DEEP-POC 模型，隔离产物、区分受阻，不启动后续阶段 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |
| 无人值守04自动传递全部确认候选到05，受阻后自动交给08 | 任务进程或后续阶段状态未达到预期；相关身份检查依赖 Linux `/proc`。原有失败，本轮仅归因，未修复自动执行能力。 |

## 表达复核后的完整重跑

完整 Python 测试为 631 项通过、71 项失败、7 项原有跳过。界面契约测试为 204 项通过、12 项失败。按测试名称比对，失败项与上面两份明细一致。脚本兼容问题仍包括系统路径工具不支持 GNU 参数、系统 Bash 对空数组的处理差异，以及输出解码提前失败。后台任务和部分界面重跑仍受 Linux 进程身份检查限制。部分流程状态断言的更深原因仍未证实，保留上表的具体断言结果。

完整界面系统测试通过。编译、代码规范、技能资源、脚本语法、依赖及数据集清单检查也通过。快速检查因表达扫描继续报告 143 条而提前退出，未改基线或规则。逐条判断见 [表达候选复核](expression-review-2026-12-09.md)。测试未调用模型接口。

## GitHub 快速检查复核

提交 `5c882eb` 的两项快速检查都通过编译和代码规范，并在表达检查以状态码 1 退出。远程 Python 3.11 报告 151 条相对基线新增候选，Python 3.13 报告 143 条。两种版本均未进入后续快速检查步骤。技能目录确定性检查、适配器和部分交付检查分别通过。

本地复现确认，差出的 8 条来自格式化字符串插值，都是程序变量或字段。统一读取完整格式化字符串之后，两版产生逐条相同的 151 条候选。原有 143 条的分类见表达候选复核。新增可见的 8 条分布在读取覆盖、学习说明、交付说明、提交和交付检查代码。表达基线及判定规则没有变化，快速检查仍失败。两个版本各自通过 30 项表达与技能相关测试。未调用模型接口。
