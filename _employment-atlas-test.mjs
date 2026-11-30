import assert from 'node:assert/strict';
import { employmentEngine, readEmploymentData } from './_employment-data.mjs';

// Positive / negative expectations describe selected boundaries, not every
// reasonable career for a student. Hold the catalog and clock fixed across pairs.
const cc = employmentEngine(readEmploymentData());
const jobs = cc.allRequirements().filter(job=>job.kind==='job');
const asOf = new Date('2026-11-27T04:00:00Z');
const cases = [
  ['应用统计学', '', ['data','finance'], ['software','supply']],
  ['应用统计学', '用SQL汇总销售报表，做经营分析', ['product','data'], ['software'], 'product'],
  ['应用统计学', '筛选供应商，负责询价比价和采购寻源', ['supply'], ['product'], 'supply'],
  ['汉语言文学', '', ['content','education'], ['people','product']],
  ['汉语言文学', '开展用户访谈，整理问卷分析', ['product'], ['people'], 'product'],
  ['汉语言文学', '负责简历初筛和面试安排', ['people'], ['product'], 'people'],
  ['计算机科学与技术', '', ['software','systems','data'], ['people']],
  ['计算机科学与技术', '编写接口测试用例并跟踪缺陷', ['systems'], ['people'], 'systems'],
  ['计算机科学与技术', '剪辑短视频并负责视频剪辑', ['content'], ['people'], 'content'],
  ['机械设计制造及其自动化', '', ['mechanical','manufacturing'], ['content']],
  ['机械设计制造及其自动化', '使用SolidWorks完成工装建模', ['mechanical'], ['content'], 'mechanical'],
  ['机械设计制造及其自动化', '负责来料检验并编写抽检报告', ['reliability'], ['content'], 'reliability'],
  ['电子商务', '', ['commerce','product'], ['hardware','embedded','reliability']],
  ['网络与新媒体', '', ['content'], ['systems']],
  ['历史学', '用Git协作提交文档', [], ['software']],
  ['历史学', '整理表格、负责团队沟通和项目管理', [], ['people','software']],
];
const errors = [];
let misses = 0, extra = 0, reasons = 0;
for (const [major, desc, include, exclude, experience] of cases) {
  const achievements = desc ? [{title:'校外实习', type:'实习', desc, verificationStatus:'user_confirmed'}] : [];
  const p = cc.ccProfileFromState({profile:{major,achievements},jobs:{preferences:{}}});
  const related = new Map(cc.careerAtlas(p,jobs,[],asOf).filter(d=>d.related&&!d.excluded).map(d=>[d.id,d]));
  const absent = include.filter(id=>!related.has(id));
  const unexpected = exclude.filter(id=>related.has(id));
  const wrongReason = experience && !related.get(experience)?.reason.includes('校外实习');
  misses += absent.length;
  extra += unexpected.length;
  reasons += Number(Boolean(wrongReason));
  if (absent.length || unexpected.length || wrongReason) errors.push({major,desc,absent,unexpected,wrongReason});
}
console.log('Atlas calibration:', {profiles:cases.length, missed:misses, unexpected:extra, missingExperienceReasons:reasons});
assert.deepEqual(errors,[]);

// Verify attribution and ordering independently of the pairwise direction labels.
function atlasFor(profile, preferences={}) {
  const normalized = cc.ccProfileFromState({profile,jobs:{preferences}});
  return cc.careerAtlas(normalized,jobs,profile.courses,asOf);
}
const draft = {title:'秋季实践',type:'实习',desc:'准备面试安排',verificationStatus:'unverified'};
const confirmed = {title:'暑期实践',type:'实习',desc:'负责简历初筛',verificationStatus:'user_confirmed'};
const find = (atlas,id) => atlas.find(node=>node.id===id);
for (const achievements of [[draft,confirmed],[confirmed,draft]]) {
  const atlas = atlasFor({major:'历史学',achievements});
  assert.match(find(atlas,'people').reason,/暑期实践.*简历初筛/);
  assert.equal(atlas[0].id,'people');
}
assert.match(find(atlasFor({achievements:[draft]}),'people').reason,/待确认经历/);
assert.equal(find(atlasFor({achievements:[{...confirmed,verificationStatus:'rejected'}]}),'people').related,false);
const courses = [{name:'教学设计',status:'在修'}, {name:'人力资源管理',status:'候选'}];
const courseNodes = atlasFor({major:'历史学',courses});
assert.match(find(courseNodes,'education').reason,/在修课程.*教学设计/);
assert.equal(find(courseNodes,'people').related,false);
const preferences = {primaryDirectionId:'supply',excludedDirectionIds:['people']};
const byPreference = atlasFor({achievements:[confirmed]},preferences);
assert.equal(find(byPreference,'supply').reason,'已设为求职意向');
assert.equal(find(byPreference,'people').excluded,true);

const dataJobs = cc.distinctPostings(jobs,asOf).filter(job=>
  cc.jobFamilyOf(job)?.directionId==='data' && !cc.jobFreshness(job,asOf).ended);
function checkDataExperience(title,desc,expectedId) {
  const profile = cc.ccProfileFromState({profile:{major:'应用统计学',achievements:[
    {title,desc,type:'实习',verificationStatus:'user_confirmed'}]},jobs:{preferences:{}}});
  const original = cc.forwardMatch(profile,dataJobs,asOf).all;
  const ranked = cc.rankDataWork(profile,original);
  assert.ok(find(cc.careerAtlas(profile,jobs,[],asOf),'data').reason.includes(title));
  assert.equal(ranked[0].req.id,expectedId);
  assert.ok(ranked[0].workReason.includes(title));
  assert.equal(ranked[0].matchScore,original.find(m=>m.req.id===expectedId).matchScore);
  assert.equal(cc.rankDataWork({...profile,personalized:false},original),original);
  profile.evidences[0].verificationStatus='rejected';
  assert.equal(cc.rankDataWork(profile,original),original);
}
checkDataExperience('数据开发实习','','tx_1283126531220382720');
checkDataExperience('平台项目','维护 ETL 流水线并进行数仓分层','tx_1283126531220382720');
checkDataExperience('经营实习','跟踪经营指标并维护销售看板','wh_5b57034d96');

const mixedProfile = cc.ccProfileFromState({profile:{major:'应用统计学',achievements:[
  {title:'业务实习',desc:'负责业务数据分析',type:'实习',verificationStatus:'user_confirmed'},
  {title:'课程项目',desc:'完成特征工程与模型训练，维护 ETL 流水线',type:'项目',verificationStatus:'user_confirmed'},
]},jobs:{preferences:{}}});
const actual = cc.rankDataWork(mixedProfile,cc.forwardMatch(mixedProfile,dataJobs,asOf).all);
const tencent = actual.find(m=>m.req.id==='tx_1282707405033302017');
assert.equal(tencent.sharedTasks,2);
assert.match(tencent.workReason,/业务实习.*数据分析/);
assert.match(tencent.workReason,/课程项目.*特征工程|课程项目.*模型训练/);
for (const [id, count, reason] of [
  ['jr_1q4i1ul',1,/“模型训练”与岗位原文中的“模型训练”/],
  ['jr_u4xcs5',0,/职位名称中的“数据分析”/],
  ['wh_939661b069',0,/职位名称中的“算法实习生”/],
  ['jr_jzfyi2',0,/^$/],
  ['wh_56d060c40a',0,/^$/],
]) {
  const match = actual.find(m=>m.req.id===id);
  assert.equal(match.sharedTasks,count,id);
  assert.match(match.workReason,reason,id);
}

// Hold all other metadata constant so that only the supplied JD can change the order.
const fixture = (id,title,jdText) => ({...tencent,req:{...tencent.req,id,title,jdText}});
const list = [
  fixture('title','算法实习生',''),
  fixture('single','实践岗','岗位职责：负责模型训练。'),
  fixture('mixed','实践岗','任职要求：本科。\n岗位职责：维护 ETL 流水线，完成特征工程。'),
  fixture('triple','实践岗','维护 ETL 流水线。跟踪经营指标。完成模型训练。'),
  fixture('bonus','实践岗','岗位职责：整理文档。\n加分项：熟悉 ETL 与特征工程。'),
  fixture('negative','实践岗','不涉及模型训练，仅负责会议安排。'),
];
let ranked = cc.rankDataWork(mixedProfile,list);
assert.deepEqual(Array.from(ranked,m=>m.req.id),['triple','mixed','single','title','bonus','negative']);
assert.deepEqual(Array.from(ranked,m=>m.sharedTasks),[3,2,1,0,0,0]);
assert.match(ranked[3].workReason,/职位名称/);
assert.equal(ranked[4].workReason,'');
const duplicate = {...mixedProfile,evidences:[...mixedProfile.evidences,...mixedProfile.evidences]};
assert.deepEqual(Array.from(cc.rankDataWork(duplicate,list),m=>m.sharedTasks),[3,2,1,0,0,0]);
const blocked = {...list[3],eligibility:{status:'FAIL'}};
assert.equal(cc.rankDataWork(mixedProfile,[blocked,list[0]])[0].req.id,'title');
