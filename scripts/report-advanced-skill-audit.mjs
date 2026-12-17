import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
const [beforePath='test-results/advanced-skill-effects/published-before/verification.json',
 afterPath='test-results/advanced-skill-effects/candidate/verification.json',
 outputPath='test-results/advanced-skill-effects/report.md']=process.argv.slice(2);
const before=JSON.parse(await readFile(beforePath,'utf8')),after=JSON.parse(await readFile(afterPath,'utf8'));
for(const data of [before,after]){
 assert.equal(data.routes.length,13);assert.equal(data.uniqueSkills.length,73);
 assert.ok(data.routes.every(route=>route.skills.length===6));
 assert.equal(data.routes.flatMap(route=>route.skills.flatMap(skill=>skill.checks)).length,data.checks);
 assert.deepEqual(data.pageErrors,[]);
}
assert.ok(after.passed);assert.equal(after.failures.length,0);
const path=resolve(outputPath),link=p=>relative(dirname(path),resolve(p));
const line=(...cells)=>'| '+cells.map(value=>String(value).replaceAll('|','／').replaceAll('\n',' ')).join(' | ')+' |';
const passed=skill=>skill.checks.every(check=>check.passed);
const failedIds=[...new Set(before.failures.map(f=>f.id))];
const text=[
 '# 進階二轉技能實測紀錄','',
 `對照版本：${before.reference === "working-tree" ? before.baseRevision.slice(0,7) : before.reference}。修正版基準：${after.baseRevision.slice(0,7)}。`,
 `檢查 13 條路線、78 個職業技能欄位，共 73 種不同技能；修正後 ${after.checks} 組檢查通過。`,'',
 `對照版本有 ${failedIds.length} 種技能的部分效果未通過；修正後均通過。本報告保存發布前的對照結果，發布狀態以部署紀錄為準。`,'',
 '## 各路線結果','',
 line('職業','對照版本完整通過','本機修正後','對照版本未通過項目'),
 '| --- | --- | --- | --- |',
 ...after.routes.map(route=>{
  const old=before.routes.find(r=>r.job===route.job&&r.gender===route.gender);
  return line(route.name,old.skills.filter(passed).length+'/6',route.skills.filter(passed).length+'/6',old.skills.filter(s=>!passed(s)).map(s=>s.name).join('、')||'—');
 }),
 '', '## 測試方法與範圍','',
 '- 使用遊戲原生職業、技能、怪物、傷害、受擊、移動、持續傷害與回復流程，量測實際 HP 與位置變化。',
 '- 控制隨機種子、時間與角色能力值，在無障礙測試場景隔離每項技能效果，排除裝備、其他技能與刷怪干擾。',
 '- 檢查原生自動施放、詠唱、冷卻、目標距離與視線、一般怪／首領差異、範圍與連擊、持續時間、天賦與遠征強化。',
 '- 額外檢查三種塔羅牌、追加施放次數、額外目標、擊殺回復、複製攻擊與毒傷，以及原有／複製地面傷害同時存在。',
 '- 隊友治療涵蓋原生發送內容、協定驗證與原生接收回復；傳輸使用本機測試接點，沒有向公開隊伍送資料。',
 '- 本次驗證技能戰鬥效果；沒有宣稱涵蓋所有地圖、裝備與技能組合，也未以視覺特效有出現作為效果通過依據。','',
 '## 每招技能與檢查項目','',
 ...after.routes.flatMap(route=>[
  '### '+route.name,'',line('專精／層','技能','結果','檢查項目'),'| --- | --- | --- | --- |',
  ...route.skills.map(skill=>line(skill.branch+'／第'+skill.layer+'層',skill.name,passed(skill)?'通過':'未通過',skill.checks.map(check=>check.name).join('；'))),''
 ]),
 '## 原始證據','',
 `- [對照版本 JSON](${link(beforePath)})`,
 `- [本機修正後 JSON](${link(afterPath)})`,
 '- JSON 包含每項檢查的通過／失敗、可重現錯誤與前後數值證據，以及三個原生程式檔的 SHA-256。','',
 '## 重跑','',
 '```sh',
 'RO_AUDIT_OUTPUT=test-results/advanced-skill-effects/candidate/ npm run test:advanced:effects',
 `node scripts/report-advanced-skill-audit.mjs ${beforePath} test-results/advanced-skill-effects/candidate/verification.json test-results/advanced-skill-effects/report.md`,
 '```','',
 '部署後，將 RO_PREVIEW_URL 設為相同提交的網站網址，再執行：','',
 '```sh',
 'RO_AUDIT_URL="$RO_PREVIEW_URL" RO_AUDIT_OUTPUT=test-results/advanced-skill-effects/published-final/ npm run test:advanced:effects',
 '```',''
].join('\n');
await writeFile(path,text);console.log(path);
