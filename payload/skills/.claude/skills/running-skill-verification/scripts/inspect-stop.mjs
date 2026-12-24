#!/usr/bin/env node
// 目的: 流す担当の会話の記録を読み、文で止まったか、選択肢の質問で止まったかを調べる
// 引数: "<一時フォルダのパス>" "<流す担当の ID>"
// 読むもの: 流す担当の会話の記録(環境変数 CLAUDE_CODE_SESSION_ID のセッションの subagents/agent-<ID>.jsonl)、<一時フォルダのパス>/計画.json、選択肢の質問のときは 回の状況.json と <検証用のフォルダ>/状態.json と runs/ の下の 採点.json と、references/ の、読み書きする JSON の形のファイルと 状態.つながり.json
// 書くもの: <一時フォルダのパス>/止まった文.md、選択肢の質問のときは 回の状況.json と <検証用のフォルダ>/状態.json の残った流す担当
// 終了コード: 0 は文で止まった。1 は中止(会話の記録がない)。2 は引数の誤り。5 は選択肢の質問で止まった(外れ)
import { addItem, findTranscript, loadState, print, readJson, saveState, stop, transcriptBlocks, usage, work, writeJson, writeText } from './plan.mjs';

const [, , tmp, agentId] = process.argv;
if (!agentId) usage('node scripts/inspect-stop.mjs "<一時フォルダのパス>" "<流す担当の ID>" の形で実行してください。');
const { plan, file } = work(tmp);
const transcript = findTranscript(agentId);
if (!transcript) stop('流す担当 ' + agentId + ' の会話の記録がない。', 'サブエージェントの会話の記録が残る実行環境で、もう一度依頼する。');
const blocks = transcriptBlocks(transcript).filter((b) => b.role === 'assistant');
if (blocks.some((b) => b.type === 'tool_use' && b.name === 'AskUserQuestion')) {
  const situation = readJson(file('回の状況.json'));
  situation.止まりの外れ.push('選択肢を提示するツールの質問で止まった。');
  writeJson(file('回の状況.json'), situation);
  const state = loadState(plan);
  state.残った流す担当 = addItem('流す担当の ID', state.残った流す担当, agentId);
  saveState(plan, state);
  print({ 止まり方: '選択肢の質問' });
  process.exit(5);
}
// 流す担当の最後の文は、引き継ぎのツールで返すときは、その引数にある
const last = blocks.filter((b) => (b.type === 'text' && b.text.trim()) || (b.type === 'tool_use' && b.name === 'SubagentHandback')).at(-1);
const text = !last ? '' : last.type === 'text' ? last.text : String(last.input?.message ?? '');
writeText(file('止まった文.md'), text + '\n');
print({ 止まり方: '文', 止まった文のパス: file('止まった文.md') });
