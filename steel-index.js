// 平米用钢量对比库（网站算完自动拿来比）。
// 规则：只收有手算稿（深化清单）的项目，handT 用手算稿汇总表的总重（含锚栓，不含栓钉个数、栏杆米数），不拿网站自己的结果当标准，
//   免得漏算的项目把标准拉低、越比越“合理”。ourT 只是记录网站当时算出来的数，方便看网站和手算差多少。
// area：占地面积（m²），floorArea：楼层面积（m²，二层、夹层等，不含屋面），都是网站从各平面图轴网自动量的（同一套口径，新项目也这样量）；
// craneT：图上读到的吊车最大起重量（t），0 = 没吊车。
// 新算完一个有手算稿的项目，把它加进来（网站 Excel“提醒”页第一行有这几个数）。
export const STEEL_INDEX = [
  { name: '合肥40号', handT: 931.2, ourT: 920.3, area: 3486, floorArea: 7474, craneT: 5, note: '多层框架（3.88/7.88/12.88 m 楼层）+ 5t 吊车' },
  { name: '合肥41号', handT: 2135.4, ourT: 2131.6, area: 53468, floorArea: 0, craneT: 0, note: '单层门式刚架，局部夹层（夹层面积没量到）' },
  { name: '合肥43号', handT: 4015.8, ourT: 3979.4, area: 49226, floorArea: 0, craneT: 40, note: '单层门式刚架 36 m 跨，40t 吊车 3 跨，局部办公楼、重载屋面、设备平台' },
  { name: '合肥44号', handT: 3978.4, ourT: 3927.5, area: 49226, floorArea: 0, craneT: 40, note: '同 43 号柱网，40t 吊车' },
  { name: '合肥45号', handT: 3192.8, ourT: 3089.7, area: 43395, floorArea: 2205, craneT: 40, note: '单层门式刚架，20t/40t 吊车，办公部分两层' },
  { name: '大连致和', handT: 929.2, ourT: 925.4, area: 23320, floorArea: 0, craneT: 0, note: '单层门式刚架（生产车间 + 门卫）' },
  { name: '摩洛哥工厂', handT: 1429.8, ourT: 1409.8, area: 6903, floorArea: 5518, craneT: 20, note: '1# 车间两层 + 20/5t 吊车，2# 仓库，设备房；1# 车间二层满铺' },
  { name: '璧山能源中心', handT: 185.7, ourT: 173.5, area: 2901, floorArea: 559, craneT: 0, note: '单层门式刚架 + 局部夹层' },
];
