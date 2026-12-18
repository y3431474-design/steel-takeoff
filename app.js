const RULES_VERSION = 'v48（2026-12-18）';
// 吊车附属件推算参数（图上没画时用；可按项目改）
const CRANE_ACC = { walkKgM2: 33, wSingle: 0.8, wDouble: 0.9, railKgM: 10, stopKg: 120, };
const WALK_BEAM = '吊车走道梁（边梁、收边角钢）';
const CHANGELOG = [
  ['v48', '2026-12-18', '柱脚板件按柱脚详图逐块量（通用规则，不再只按比例估）：①用详图里那组锚栓孔定位底板；同一张图上挨着几个柱脚详图时，文字和尺寸按离哪组锚栓孔近归哪个详图（不串到隔壁详图）；比例按详图尺寸标注聚类取中位数（和图元顺序无关，标注互相打架时不定比例），没有标注时按只套住一个孔、孔在正中的方形垫板反推；②底板：写了“底板-36x800x800”完整规格的按规格挑尺寸对得上的轮廓；板厚先看文字（几种写法互相打架时取和立面对得上的，都对不上就不定），再看立面里和底板同宽、上下对齐的薄板，立面板宽对不上时量出的板厚只当推算；③加劲板认窄长矩形（重复画的只算一次）或两条挨着的平行线（一条线被两块板共用的认不清、不算），H 形柱截面（翼缘+腹板，闭合矩形画的也查）不算；引线只沿引线自己的图层走、碰到构件轮廓就停，末端附近有两块板分不清的不用；板高先看标注，再按平面位置到立面里量这块板自己的边线或轮廓（底板上表面那根线、柱边线不参与）；同厚度另一处标注的高度、立面里统一高度只当推算；④抗剪键长度要在立面里找到和型钢宽/高对得上的两条边线，只有一根线、或者有几种写法（有/无柱间支撑时）的当推算；⑤每种柱脚一行按图量的、一行推算的（标“推算”，依据写在备注），数量=柱脚平面上的编号个数；量不出的件不猜、写进提醒；⑥柱节点板比例里按柱脚个数扣掉已量的柱脚（每个柱脚平均重量×这行柱的根数，不超过这根柱自己的比例件），不再全项目按同一个百分比扣；⑦柱脚详图量过的，柱脚平面上带柱编号的行不再按固定尺寸另估底板、加劲板（原来柱脚平面上的支撑也被当成柱脚估了底板，已去掉），没单列锚栓垫板时垫板照估；⑧刚架梁柱节点按节点详图逐块量：刚架立面里的详图索引（圆圈中间一道横线，上面详图号、下面图号）按所在那榀刚架数出每个节点用了几处 × 榀数；对应的节点详图（圆圈里只写详图号，轴号圈不算）里，带螺栓的矩形（正视图）给端板长宽，立面里同长的细长板给板厚和块数，写了“-800x380x30”这类规格且尺寸对得上的按文字；端板加劲肋、加劲肋按文字规格，块数按常用构造推算（单独成行）；量出来的按归属从刚架梁、刚架柱的节点板比例里扣掉'],
  ['v47', '2026-12-17', '①出结果前的自动修正留痕：Excel 新增“自动修正明细”页，网站按通用规则自己改过的行（去重、按标高/同类推长度、乘处数、改归类等）逐条列出原值、新值和依据；证据不足没改的单列。②编号引线（GPT-6.3 复核意见）：编号画了引线、引线终点却没落在同类构件线上（落在拉条/轴线上，或伸进一片平行檩条中间）时，不再退回去按“离字最近的线”配，也不再按同类构件长度另加一根；按图上构件原规格计，提醒里写明引线终点落在什么上、图上没有适用范围，并给出“如果按这个编号算会差多少吨”供核对。'],
  ['v46', '2026-12-17', '64号对照：①图注里带序号的“2.GZ2:箱型柱200x200x8x8”“4.GKZ1为H450x350x12x20”也当作构件规格读（以前只认“GZ1:…”开头的一行）；②“未注明的梁顶面标高为 x”（多个“面”字）也认作本图梁顶标高；③几张同名的“夹层钢梁布置图”各管一块夹层时，柱底不再拿同一张视图里自己的标高当“下层平面”（以前 GKZ1 被算成 0.45 m，现在按柱底到本图梁顶 5.85 m）；④参数式构件表（表头分栏 h、b1、b2、c1、c2、t，如檐口檩条 EP1/EP2）按展开宽×厚度算单重；⑤“2.未注明钢梁均为GL3015”：去掉图注序号，编号允许 4 位数字，“钢梁/次梁”说明管主梁、次梁图层；⑥写在视图图名正下方的“未注明…均为…”图注只管这个视图，且只管到这个视图已标编号构件范围的 2 倍以内（别处节点详图里的梁翼缘线不再按它计）；⑦刚架梁连接板/加劲肋比例 8% → 15%（用户确认：43、44、46、54、64号详图清单里刚架梁零件占主材 14.6%~20.9%，中位数约 15%；默认改为 20/15/15/3/15/40）。'],
  ['v45', '2026-12-17', '拿54号详图结构汇总（手算）复核：①屋面檩条分区表的表头写在表格右端（平面镜像布置，表格往左延伸）也能认；表格竖线只认表格线，不再被标注图层的引出线切成一跨一区；搭接长度行也按表格方向读。②分区表格子是轴线穿过表格分开的（表格自己只有外框）：按轴线分格，写了编号的格归该编号，空格归最近的有编号格，表格最两头那一格的编号（端跨单独定义）只管自己那一格。③系杆图层上成束平行（间距 ≤2.5 m、≥4 根）又没编号的线，是平面里画出的雨篷檩条，不再按系杆推断编号；有雨篷檩条布置图时按它的标准檩条计入（推算；平面图上画了就按平面算，拿不准是否和详图同一处时按量多的计）。④梁编号后面括号里写梁顶标高/上下梁（“GL2(梁顶标高5.850)”）也认作编号。⑤柱间支撑立面图名写了几根轴线（“B、F轴柱间支撑结构布置图”）也按立面处理：门式支撑横梁等直接写截面的构件能算到，根数按轴线数乘。⑥柱脚详图没写锚栓直径、只写了“垫板孔d=35”时按孔径推直径；柱脚编号旁边的抗剪键“-120X30”被误读成这个编号的规格时，仍按柱脚数锚栓。'],
  ['v44', '2026-12-17', '54号对照：①导出 Excel 时 T 型、十字形截面（柱旁“+T400x330x8x20”等附加柱）的主材行漏写，明细合计比页面总重少（54号少约 50 t、53号少约 36 t），已补上，没有专门写法的截面也按每米单重写一行，保证 Excel 合计和页面一致；②构件表的材质栏离编号较远、读不到材质时，以前会被当成“碰巧排在一条线上的标注”丢掉，导致这张图的柱/梁配到别的图的同名编号（如办公区 GKZ1~6 配成附房的截面）；现在编号正上方有“构件编号/编号”表头的行一律当表格行保留；③规格认“十字 H600x350x16x20+H500x300x16x20”（按两个 H 相加）和“矩形钢管200x10”；柱平面里写成十字的柱按主 H 和刚架柱比对去重；④“14、19轴墙面檩条布置图”这种数字轴用顿号的图名能认，按两处计；⑤楼板说明（“楼板说明”“此范围板厚100mm”）只写在同一区域某一张平面上时，同区域各层梁平面（含写了板厚的“重载屋面…梁平面”）都算栓钉；栓钉间距认“栓钉Φ16x115@305”写法；⑥门口典型雨篷（轴线没画轴号圈、两边轴线上写“雨篷梁”，常画在檩条布置图旁）也按“只画一跨”认，雨篷梁方向按“雨篷梁”字的方向定，一起上传建筑图时处数、宽度取建筑平面里贴墙、大小相当的雨篷投影；同一个典型雨篷在几张图上各画一遍的只算一次。'],
  ['v43', '2026-12-16', '53号手算稿对照：①通用楼梯（“楼梯通用 一层结构平面图”这种只画一部、图名没写几部）按柱脚/柱平面里标“梯柱”的柱脚编号（如 ZJ-13，及“未注明梯柱余同”的同样大小柱）数出全楼梯柱根数 ÷ 每部梯柱数，得出部数，楼梯图上量到的梯梁、梯柱、花纹钢板、栏杆都乘部数（推算，请核对）；以前只算 1 部；②同一部楼梯已按楼梯尺寸整根推算了梯斜梁的，平面/剖面里量到的同编号线只是投影或其中一段，不再另算；整套只有一部楼梯时，剖面里量到、平面里也量过的同编号梁按平面计一次；③上层夹层柱立在下层梁上时，下层图里有几条“未注明梁顶标高均为 x”说明、离这个位置远近差不多（第二近的不到最近的 2 倍远）又写的不一样：分不清归哪条，取低的（柱更长，偏保守）并在备注里提示（53号：(二)层 GKZ3520 立柱全部按 4.33 起算，和建筑图 5.5 m 楼层、手算 4.62 m 一致）；④楼层平面上用引线指到柱上的柱编号，判断是不是和刚架柱同一位置时，按引线末端的柱位定字母轴（之前按文字位置，偏出 3 m 会错配到 A/B 轴刚架柱）。'],
  ['v42', '2026-12-16', '图纸全覆盖核对（通用）：DWG 里每张图（布局 → 图框 → 图名）逐张列出归类、被哪个算量模块用了、算进多少（网页“图纸清单”、Excel“图纸清单”页）。图面上有构件截面/编号/刚架编号、但没有任何模块用到的图，没认出图名却有构件内容的图框，图上出现但清单里没有的刚架编号，都放在网页结果最前面的红框和 Excel“提醒”页第一段，不再静默漏掉。归类不只看图名关键词，也看图面内容：图名带刚架编号、图面有 3 处以上 H/箱形截面的，按刚架立面读（如“GJ-1 构件图”）。已算进去的图上还有清单里一根都没有的截面，提醒核对。'],
  ['v41', '2026-12-16', '53号确认项按“有图依据的都计入、重复的按图去重”做成通用规则：①构件表里写“t=2.0mm(见大样)”的冷弯异形檩条（G型檩条等），按“G型檩条1大样”上各段尺寸相加得展开宽度，按钢板展开计重（推算）；②夹层/楼层平面的柱和刚架柱在同一位置、截面不同：按图分段，柱底到本图梁顶按本图截面，以上按刚架详图（刚架那根相应截短）；③山墙/端榀刚架这种在数字轴线上的刚架（如 1 轴 GJ-12）：楼层平面上落在这根轴线上、截面和这榀刚架某段柱相同的柱，就是那段刚架柱，不再重复算（每种截面最多认刚架里有的根数）；柱编号用引线指到柱上的，按引线末端的柱位定轴线；④图名没写标高、只写“未注明梁顶标高均为 x”的上下两层夹层图，也比上下层：上层柱下面是梁的，从下层梁顶起算（之前按落地算）。'],
  ['v40', '2026-12-16', '53号对照：①刚架立面图名写“GJ-01布置图/立面布置图”也认（之前只认“详图/立面图”，41 榀刚架整套没算）；②截面文字排成一行写在刚架上方时，离构件可放宽到 16 m（雨篷外挑梁比屋面梁低很多）；③同一根柱上下两段写两个截面、图面按一个宽度通长画的，下段也配上并在两字之间分段；④“夹层结构施工图(一)”这类图名也认，夹层平面里的柱按点算，柱顶按离柱最近的“该夹层范围内未注明梁顶标高均为 x”（图名下方副标题里的也认），和刚架柱同一位置且截面等于刚架柱某一段的不重复计；⑤“刚架及屋面支撑结构平面布置图”是平面图，不再当刚架立面去重（屋面水平支撑、屋面系杆之前被整张扣掉）；⑥柱间支撑立面顶排系杆去重按局部最高判断（立面分两段上下错开画时也能认）。'],
  ['v39', '2026-12-16', '连接板/加劲肋比例按构件类型分开（用户确认，参考GPT核查的区间）：门式刚架柱 20%、刚架梁 8%，新增吊车柱 40%（默认 20/15/8/3/15/40）。吊车柱自动认：刚架立面里柱身中段一侧伸出牛腿（两条贴柱外皮的水平短线，上下距 150~1500），或柱旁画了吊车梁截面（图层名带“吊车/DCL”）；全套图要有吊车参数（轨顶标高、Gn=、工作制级别）或“吊车梁”标注才认，只在总说明里顺带提到起重机的不算；上下分段画的吊车柱两段都按吊车柱。吊车牛腿已单独估的那行按吊车柱重量分摊从 40% 里扣掉，不重复算。'],
  ['v38', '2026-12-16', '十字形组合柱下段写成“十字柱 H600x300x8x16”（中间是空格、没有冒号）时也认作主截面，配旁边的“+H…”一起算；以前只认“十字柱：H…”。'],
  ['v37', '2026-12-16', '继续对照合肥47号手算稿（通用规则）：①吊车牛腿：“吊车梁,牛腿,柱连接节点图”里读牛腿截面（如 H550x350X12X20）、长度（按上下翼缘线定详图比例后量）和写了“双面设置”的加劲板，个数 = 每条轨道线上吊车梁的支座数，单列一行归钢柱；②吊车走道板：节点详图里没画、全套图文字里也没有“走道/检修道”时，走道板和走道板栏杆列出但不计入；③檩条分区表某一区写“2Z250X75X20X2.5”这类两根拼、构件表同编号是单根的，这一区按两根拼算。'],
  ['v36', '2026-12-16', '对照合肥47号手算稿（深化清单）补两类漏算（通用规则）：①屋面檩条平面里隅撑画成跨在屋面梁上的示意短线、但隅撑图层同时也是墙面图上的构件图层时，原来按构件线规则要求≥1 m 而全部丢掉；现在不到 1 m 的隅撑示意短线按“示意短线”规则计，跨在梁上的按两侧各一根；②屋面直拉条没画在构件/拉条图层（画在“附注”等图层）、但图上写了“L型：L35x1.5mm 双层3道”这类做法的：取和檩条垂直、穿过至少 3 根檩条的长直线按图量长度，双层×2，道数不到两跨的不认；这张图已按拉条图层算过直拉条的不再算。'],
  ['v35', '2026-12-16', '钢楼梯按平面、剖面综合推算（通用规则）：①楼梯图名“LT1 一层平面图”“LT1 标高2.600平面图”“LT1 夹层平面图”认作同一部楼梯的各层，同图几张同字高的小图名也认作图名；②同一张图上的楼梯剖面里逐跑标了踢面尺寸（如“162.5x16=2600”）的，逐跑取一跑高和踏步数；剖面各跑合计要和这部楼梯的总高（图名标高、平面标高）相差不超过 50 mm（或 1%）才用，同一跑两侧重复标的只算一次，一层总高和逐跑都标的取逐跑；中间平台 = 跑数 − 1；③楼梯花纹钢板已按平面/剖面单独算的，原来“平台板/栏杆/梯段连接件 = 梯梁重 × 200%”这笔经验量先扣掉已算的板重和栏杆，只剩连接件，扣完不剩就不加（避免重复）；楼梯栏杆按梯段斜长算米数：两跑并排的每跑靠梯井一侧一道，单跑两侧各一道，顶层梯井口加一道水平护栏，单重同平台栏杆；构件表整行文字区分楼梯构件：梯段/梯斜梁每跑两侧各一根、斜长逐跑算；平台梁按楼梯总宽；梯柱高度按剖面里柱线从底到顶量（轴线、标注图层不算），根数按楼梯平面里画的柱；剖面只画了一部、同图另一部楼梯尺寸一致的，按同样配置计；④“楼梯间钢梁平面布置图一/二”这类同名图，一张只认到数字轴、另一张认到字母轴时，也比较字母轴，不同位置的不再当重复图。'],
  ['v34', '2026-12-16', '对照合肥47号图纸查出的识别错误，改成通用规则：①立面里判“端轴以外的外挑梁”，要求梁端伸过最外侧的柱、而且端头下面没有往下伸的柱线；立面轴号漏读一根（如 34 轴）时，端跨里两头有柱的门式支撑横梁不再当外挑梁，平面图里檩条/拉条/支撑图层上的线也不再套用外挑梁截面（原来把端跨 55 根檩条按 H500 算了 34 t）；②柱间支撑立面里横写在梁上的截面，已经按双线轮廓计入的，不再按“门式支撑横梁”再算一遍，只改类型；③构件表一行写几个编号的都能认：“GDL1(a、b)”= GDL1、GDL1a、GDL1b，“GKL1/2”“ZC1~3”“GL01~GL05”逐个展开，同一规格；吊车说明里“Gn=20/10t”也认作起重量；④立面里的外挑梁，平面同一字母轴、端轴以外已有同截面的编号构件（如每根都标了 YPL1 的雨篷梁）时按平面编号计，立面不重复计；立面画了斜拉杆、平面没画的，其余各根按同样拉杆推算。'],
  ['v33', '2026-12-16', '对照合肥46号手算稿（深化零件清单）的吊车附属件：①吊车梁节点详图画了走道板、但只画了两条吊车梁之间那种（没写“边梁”）时，只算中柱两侧共用的走道，边柱一侧单侧走道列出来但不计入（可勾选），栏杆也只按计入的走道算；②中柱两侧两条轨道线长短不一（一条只到伸缩缝）时，走道长取两条重合的那段，不再取长的；③车挡仍按每条轨道线两头各 1 个计入；同一条轨道线上相邻两跨吊车梁之间的空比这条线上平常的缝大 300 mm 以上（且不超过 3 m）算在伸缩缝处断开，断开处两边各加 1 个车挡，单列一行、默认计入（轨道连续、吊车能开过去的去掉勾）；④墙面图里洞口图层（HOLE_PM 这类）、图名下划线图层上没编号的线，不再按“未注明窗柱/窗梁/檩条”的规格算成构件；⑤栓钉：节点选用表里每张表各写剪力钉规格（框架梁 Φ19、次梁 Φ16）时，按表里列的构件编号分直径，排数按这根梁那一行（“一排 @200”“二排 @200”）；“二排 @200”这种汉字排数也能读。'],
  ['v32', '2026-12-16', '“面积”栏按手算稿口径：地脚螺栓/锚栓、栓钉、埋件、连接件、车挡、锚栓垫板填个数；栏杆填米数；花纹钢板、走道板、平台板填铺板面积（长×宽，单面，原来钢梯花纹板按两面、平台板和走道板没算面积）；其余构件仍按展开面积。走道板边梁、收边角钢单列“吊车走道梁”并算展开面积。汇总表分列面积合计、个数合计、米数合计和手算稿兼容混合合计（不含构件展开面积）。②构件表规格栏“截面+中文说明”（如“2L100x6 双拼角钢圆钢”）按截面认，说明和截面对不上时提醒。③柱间支撑布置图/立面里横线上只写截面、没编号的 H 型钢（门式支撑横梁）按这根线量长度计入；柱旁竖写“+450x250x6x12”（四个数、旁边注“+H”）按附加 H 认。'],
  ['v31', '2026-12-15', '“一张图代表几处”通用规则：①平台、立面、剖面等视图，轴号圈里并排画了两个不同字母轴（如“C D”）按轴数乘；图名括号“1轴(47轴)”、图名或图里说明“47轴同1轴 / 等同 / 参见 / 对称 / 镜像 / 反向 / 适用于”加轴号的，按说到的轴数乘；但另有专门画那根轴的同类图时不乘（防重复）。②自检：所有乘过的视图列出“按几处计、依据”；图上有“同/等同/对称/镜像/参见/适用于+轴号”但没用上的，红框列出原文让人核对。③柱脚锚栓：同一块底板上挨着的一组孔整组配给一个详图编号（按组中心到编号的距离一对一配），不再被相邻详图分走；详图编号下面括号里写的另一个编号（“ZJ18”下面“(ZJ19)”）没有自己的详图时，用同一个详图的孔数和规格；详图里的工字钢抗剪键型号（I10、I12）不再当成柱脚编号。'],
  ['v30', '2026-12-15', '对照合肥43号手算稿：①平台平面图名只写“5.5m激光切割平台图一”（没有“平面/布置”）也认作平台平面，板厚写英文“-6 Pattern-steel plate”的也认；没有剖切号时，紧挨板厚说明写的“-6x90@400”认作板下加劲肋；平台四周栏杆按外轮廓周长一道、10 kg/m 估（推算）。②吊车梁加劲肋等按吊车梁重量 8% 估（43、44、45 号手算稿实测 8.2%、8.4%、6.7%），不再另叠加普通 H 梁 3%。③柱脚详图里锚栓垫板规格和孔径分两行写（“-20X160X160”下一行“孔d=50.0”）也按孔径配给对应锚栓。④新加平米用钢量对比：网站从轴网自动量占地面积和楼层面积、读吊车最大起重量，算完和库里同类、有手算稿的项目（steel-index.js，用手算总重当标准）比中位数，偏离 10% 以内绿色、10%~20% 黄色、超过 20% 红框，并列出最可能的原因；Excel“提醒”页第一行也写。'],
  ['v29', '2026-12-15', '43号厂房复核：①柱平面里截面和刚架柱一样的柱，还要看位置——编号落在没有刚架的数字轴线（如端部办公区外侧的 48 轴）上的照算，落在有刚架的轴线上才当刚架柱不重复计；②小楼（办公区、设备间、重载屋面等）分层柱的柱长按同区域梁平面、板配筋平面里写的“5.450(结构板面)”“7.000(屋面)”和柱编号旁“标高：5.500~9.750m”定，不再一律按厂房屋面平均标高；③刚架立面柱下段写两行“H600x450 / +H600x300”的十字形组合柱，“+”的那个 H 按柱底到第一道楼层梁补计（推算）；④楼梯平面只写编号的梯斜梁、平台梁、梯柱按楼梯平面尺寸推算计入，图名写“LT5、LT6”的按 2 部计。'],
  ['v28', '2026-12-15', '楼层平面上的柱和刚架柱在同一位置（刚架详图里这根字母轴上有通高柱、平面柱编号靠着这根轴线和数字轴线）时算一根：全高按刚架柱，平面柱截面重就按它算并在刚架详图里扣掉同一根、截面冲突放红框，平面柱轻就不另算；圆管系杆每根两端按常用构造加封口板和连接板（推算）；柱脚详图里写了“垫板-t×a×b，孔d0=…”的，按孔径配给对应直径的锚栓、每根一块计入“锚栓垫板”；立面图“X轴立面”里的构件，先在平面图里找到 X 轴的位置，平面里同编号构件不在这条轴线上（例如屋面系杆画在 2/A 分轴上）时，立面这批是另外的构件，照算不去重；长立面旁贴着放大节点图时，和同编号正常构件首尾相接的不再按放大倍数缩短；构件表里“ZC[14”这种编号带型钢号的认作编号，截面格写“L63x6@600”+“[14a”的按格构式（双肢+缀条，缀条长按斜放估、备注写明）算并归入槽钢/角钢支撑；“圆钢Φ25”“钢管Φ165x3”“角钢L90x6”这种名称+符号的规格能读了。平台平面里没编号的梁线按构件表里对应平台的梁规格估重计入；剖面里只画了一截的平面柱按同区域整根柱高估；这些推算项都列在最上方红框，写明估法和可信度；楼板平面里的柱：下层平面也有同编号柱时，不再整批从下层楼板起算，而是逐根比位置，下层同位置没柱没梁的按落地柱从柱底算；吊车梁：图集编号（GDL9-40 这类）构件表没截面时，先读吊车梁详图里写在编号旁的截面（含不等翼缘 H1180x380(250)x10x16(14)），读不到才按跨度、起重量估；钢平台（电柜平台等）花纹钢板按平台平面外轮廓和剖面里的板厚、加劲肋推算；屋面隅撑按说明里的标志在刚架详图里数；锚栓孔：圆弧拼圆要接近整圆，十字中心线只在比圆少时才用。刚架：图框里一张立面图、详图挨着放时，按这张图自己的范围量构件，不再把旁边几榀的构件量进来；牛腿等截面高对不上的文字不再“配”到旁边吊车梁、屋面梁的长轮廓上。刚架详图只画了不同的一段、其余写“见GJ1”时，其余部分按 GJ1 补齐（同轴重画的柱、同位置同截面的梁不重复）。两张平面图（屋面图、柱脚图）标的是同一批刚架时，按位置对齐只算一遍；平面中间插画的小详图不再抢走半排刚架编号；两张图同一位置编号不同的列出来请核对。吊车梁只写图集编号（如 GDL9-20、GDL9-40，没有截面）时，按跨度和起重量估一个等效截面计入并放进红框（40t、9m 按合肥45号详图量校准）。吊车走道板：吊车梁节点详图里写了走道板规格（W188x40x2.5 波纹板、-6 花纹钢板）、“边梁 [25a”“收边角钢 L63x5”的按图算，中柱两侧共用的走道宽按两条吊车梁中心距减一个翼缘宽，边柱一侧按常用 0.8 m；轨道线长度取吊车梁首尾范围；栏杆单侧走道 1 道、中柱共用 2 道；CL-、AL- 这类没说明的编号不单独估重，也不再拿猜出来的构件身份去排除走道板（只有图上明确写“制动桁架”才不算走道板）。屋面檩条分区表：表头写“檩条型号”、编号和规格写在同一格、分区没有竖线（按轴线分区）的也能认；云线内的加强区按普通规格算并提示。轨道线按位置合并，不把同一条轨道的两条边线算成两条。没规格、量不到长度的也按参照估出来计入：图名叫“预埋螺栓/地脚螺栓平面布置图”的也当柱脚平面，柱脚详图引出说明“M56,底板厚40”认作锚栓直径，个别柱脚没读到直径按同图最多的那种估；交叉支撑编号没规格的，按两根斜线量长度、规格按只差末尾字母的编号（ZC90 ↔ ZC90a）或同类最接近的估；编号只写在轴线上的梁（如雨篷梁），长度按两侧垂直构件之间的距离估，量不到的按同图同编号的中位数；还量不到的按同图同类构件（同字母前缀）长度的中位数估。'],
  ['v27', '2026-12-15', '刚架立面里画的等截面刚架梁（图名只写 GJ12 这种编号时）原来按普通 H 梁只估 3% 节点板，改为和变截面刚架梁一样按刚架梁比例估。双槽钢（如 2[12.6）的交叉柱间支撑也按“编号写在交叉点”认，汇总单列“槽钢 支撑”。图名写两根字母轴线（如“B/D轴柱间支撑布置图”）时，这张图代表两处，构件根数×2（“1/A轴”这种附加轴、“20/21轴”不乘）。轴线立面最上面一排（柱顶）的系杆，屋面结构平面里已有同编号系杆时，按同一批不重复计。柱脚详图里只写“M36”（不带“锚栓”二字）也认作锚栓规格；柱脚平面里的“M52”小字不再当成柱脚编号。'],
  ['v26', '2026-12-15', '刚架榀数：几张平面图（如屋面布置图、柱脚布置图）标的刚架编号、个数和沿房屋排列的顺序基本一样（重合 90% 以上）时，是同一批刚架各标一遍，每种按最多的个数算、不相加（原来差一个编号就相加，榀数翻倍）；刚架立面图名下另写“(GJ03b)”的，两种刚架共用这张立面，榀数相加，注“仅…有”的构件只按那一种计。新认得的截面写法：不对称 H 型钢 H900x400(350)x10x18(16)（高x上翼缘宽(下翼缘宽)x腹板厚x上翼缘厚(下翼缘厚)，吊车梁常用）、翼缘不等宽的冷弯檩条 G260x80(120)x30x2.0；新认得图集吊车梁编号 GDL-40B1、GDL-40Z1。檩条分区表：一直画进表格里的轴线（轴线图层、或比表格高得多的长竖线）不再当分区的格子线（原来每跨被切成一格，大屋面标准檩条只认上了一跨）；搭接长度一格里写了几组数时，按“375/375”这种一般跨的写法算。平面图里只写了编号、没画线的外挑梁（如雨蓬梁 YPL1），截面和个数跟刚架立面柱外侧外挑梁对得上，按刚架立面计、不另算；长度、位置都对不上的同截面梁不再提醒“可能重复”。构件表有、图上没有的编号，如果图上修改批注写了“删除/取消 某编号”，改为黄色提醒“按已删除处理”。有吊车梁时，图上没画的吊车附属件按规则估：按吊车梁布置图把吊车梁连成轨道线，同一柱线两侧（相距 3m 内、纵向重合 80% 以上）的两条共用一条走道板；图上明确写了制动桁架的不估走道板；走道板单侧宽 0.8m、中柱共用 0.9m、按 33 kg/m² 估，车挡按每条轨道线两头各 1 个、约 120 kg 估，都标“待确定”计入总重；栏杆按走道板外侧一道通长、10 kg/m 估，也计入；吊车轨道不计入（给参考长度和吨数）。这些待确定项在结果最上方红框里单独列出各多少吨，Excel“提醒”页也放在最前面。'],
  ['v25', '2026-12-14', '没写规格的构件也估重量计入总量：平面图上有编号、构件表里没规格的（如雨篷梁 YPL2），先在同一套图的立面/剖面里找同一位置画的构件，按它的截面算（立面里分段写截面的按各段截面分别算），平面上只数标了这个编号的线（图例示意线不算）；找不到时依次用：编号附近详图/剖面写的截面、编号旁写的中文名称在构件表里的同名构件、同类构件里图上长度最接近的、同字母编号最接近的；都找不到才在结果前提醒“没法估、没算进总量”。估出来的都标“推算”，结果前提醒写明根数、每根长度、按什么截面和单重、共多重、参照了什么、可信程度。钢架立面里用引线指着的 PIPE/ROD 拉杆也算上（边柱外侧的归雨篷拉杆）；钢架边柱外侧的悬挑梁和平面图上另标编号的梁（如 YPL1）规格、根数、长度都对得上、而且平面上这些梁都在轴线上，才认定是同一批、只按钢架算一次，对不上的两边都计入并在结果前提醒“可能重复”；平面图里每面墙外雨篷梁围出的范围内、和雨篷梁垂直的系杆归“雨篷系杆”（梁根部那道檐口系杆不算，各面墙分开围，不会把房子里的屋面系杆算进去）；轴线往外延长的部分只有附近有交叉构件支撑时才切断构件；雨篷布置图/详图里线旁直接写截面、没编号的构件也算上（有轴号的按几对轴线间距和平面图比出比例，几对比出来要一致才用，按实际位置计；没轴号的典型做法先按每张图 1 处计，并提醒按建筑图核对处数和宽度）。'],
  ['v24', '2026-12-14', '补雨篷和楼梯花纹钢板：图上只画了一个“典型雨篷”（雨篷布置图写几种宽度、不画轴号）时，按一起上传的建筑平面图里的雨篷投影轮廓数处数（同一块/同一图层、深度和宽度对得上的计入，按宽度分组），雨篷梁、雨篷檩条、撑杆、斜拉条按处数和各处宽度算，典型图本身的那几根不再重复计；楼梯花纹钢板按楼梯平面图尺寸推算：梯段按（踏步宽+踏步高）×梯段宽×踏步数（剖面上踏步画成连续锯齿才算踢面，说明写不设踢面/格栅踏步的只算踏面），平台按进深×全宽，跑数按标高差÷一跑高，板厚读图上“花纹钢板”文字，单重按 GB/T 33974 花纹钢板理论重量（5mm 扁豆形 40.7 kg/m²，写了菱形/圆豆/组合形的按对应形状），计入室内/室外钢梯-花纹钢板；构件表里写“花纹钢板”的规格也按花纹钢板单重；雨篷轮廓要贴着外墙、挑出深度在典型跨的 0.7~1.3 倍；图上反复出现的编号在构件表里没有规格（如连廊雨篷梁 YPL2）时在结果前提醒，混凝土构件（旁边有配筋标注、墙柱/短柱/梁板图）、节点编号（说明写“AC* 详见节点详图”）、已按详图算了的刚架不提醒。'],
  ['v23', '2026-12-14', '出结果口径改成“全部计入、先提醒”（推算量那一格下面同时写出按图确定、推算、合计三个数）：推算项一律计入总量，不再让人勾选，推算依据、没量到的、图上冲突都放在结果前面的“出结果前请先看”和导出的“提醒”页；汇总分类改成和深化/手算清单汇总表同名（钢柱、T型柱、十字柱、箱型柱、钢梁、角钢 隅撑、折件、圆钢拉条、圆钢 支撑、屋面/墙面檩条、室内/室外钢梯、…-花纹钢板、雨棚梁、Mxx地脚螺栓-材质…），导出多一页“汇总”；地脚锚栓、栓钉的“面积”列给个数；每张图纸按小图（视图）分区，构件按所在小图归属，不再被相邻小图的图名拉走；墙面横铺板图上没画竖向次檩时按 Π50（跨中，根数同拉条）+ Π100（柱位，另加）补，图上画了的不重复，规格可在参数里改；柱旁竖写的“+T400x250x6x10”“十字柱：H…＋H…”按柱底量到上方第一根横向构件上皮补算加焊截面，按轴号对上刚架柱后整根柱归 T型柱/十字柱；上下两层平面同一位置都有柱（一层 GZ1、二层 GZ2，按柱截面方框中心一对一配对）时上层柱从下层标高起算，下层同一位置没柱但有梁穿过的按梁上起柱、也从下层标高起算，既没柱也没梁的仍按落地计入、但列入出结果前的提醒；“F-F剖面图”的剖切号画在室外钢梯平面里的，按室外钢梯归类；踏步花纹钢板按室内/室外分开估；柱平面图里标的柱间支撑（ZC）不再按柱高计、也不再归钢柱；节点图注（“图中…为刚接节点，其余均为铰接”）不再当成小图图名；栓钉：图名下写了“楼板厚度/组合楼板/楼承板”的平面梁上也算栓钉（以前只认图名里有“楼层/夹层”的），栓钉直径、间距、排数先读图（“栓钉Φ19”“剪力钉规格 M16*100”“2排@200”“剪力钉@250”、详图只画一排按一排），详图一排二排都画了又没写几排的按翼缘宽分（大于 200 两排），图上没写的按 M19@200 两排并在提醒里写明'],
  ['v22', '2026-12-14', '墙面拉条按墙面板铺向定默认原则：横铺板/横铺夹芯板 每跨 1 道拉条 + 竖向墙面次檩，竖铺板/竖铺夹芯板 每跨 2 道拉条。铺向按图上（含一起上传的建筑图）文字读，没写时在参数“墙面板铺向”里选；图上画了拉条的墙按图计，每跨道数和原则不一致时在自检里提示；整面墙没画拉条的按原则逐跨推算（长度取这一跨最低到最高一排墙梁，规格取构件表里的直拉条，说明写“墙面檩条设双层拉条”的按两层），横铺时没画竖向次檩的跨也推算竖向次檩，每跨根数默认和这一跨的拉条道数一样（参数里可改），规格取参数或图上构件表里的“竖向次檩”，都没有时不套墙梁规格、只列根数和长度；都是推算项，核对后勾选才计入；只有少数几跨画了拉条的墙不自动补，提示可能是“其余各跨同”画法。平面上只标了柱编号、按标高推不出长度的柱（如楼梯柱），同一编号在剖面里量得到柱长时，按剖面柱长 × 平面根数（同一部楼梯各层平面标的是同一批柱，只算一次；剖面里已计入的扣掉）列为推算。雨篷/雨棚图里写了梁截面、清单里却没算到这些梁时，自检红灯提示（常见只画典型一跨、根数要看建筑图）。只因构件表里有拉条才读进来的拉条层线，要真的连着至少两根檩条才算拉条（同层画的辅助线、水平支撑不算）；说明里的“双层”没写屋面还是墙面时，只管这句话所在那张图（如屋面分区表里的“双层3道”只管屋面）。'],
  ['v21', '2026-12-14', '新图纸（合肥41号，门式刚架+设备平台）读图问题修正：刚架编号写法不统一（立面“GJ01”、平面“GJ-01”）时去掉短横和数字前的 0 再对榀数；同一编号刚架画了两份立面（如图框外留着旧版）只按图框内“刚架立面”那份计，并列出两份截面的不同；两张平面图构件一样但圆圈里的轴号不同（不同位置的同样平台），或图名里的构件编号不同（LT3/LT4 楼梯），不再当重复图去掉；檩条分区表管它所在的整张平面图（大厂房进深超过 120 m 时下半部檩条原来漏掉）；认“GZ1:箱型柱400x400x16x16”这种“编号：名称+规格”的说明，规格也认“箱型柱400x…”“方管B200x10”“普通槽钢[25b”；图名带标高的平面（“6.050m 设备平台…”）按图名标高推算柱长；构件表行按文字中心对齐（编号与规格字高、对齐方式不同时）；引线横接在字旁边、或末端落在构件两条轮廓线之间时也能找到构件；楼梯表里“梯段”编号的梯斜梁按两侧各一根计、踏步板按梯斜梁长度推算（推算项）；“M27”这类螺栓直径不当构件编号（同一行写明构件名称时仍当编号）；编号标准化后撞号（立面里 GJ1、GJ01 各有一份）时不合并、按原编号分别数榀数。说明里写明“本图所有柱底板底标高为-0.400m”时，平面图上的钢柱从这个标高起算（原来从 ±0.000 算，设备平台箱型柱短了 0.4 m）。拉条层（“檩间支撑”“拉条”）上只画线、不写编号的拉条：构件表里有“檩间拉条/斜拉条”时也按构件线读出来，直拉条、斜拉条按画法分，规格取表里同类构件，分区表或说明写“双层”的按两层计（推算项）；图上的拉条已按线算过时，不再按“折件拉条”说明另估。自检新增交叉核对、红灯排在最前：刚架榀数合计对平面图轴线根数、立面编号在平面图上数不到时报警；被当成重复图去掉的列出吨数；无编号构件线按长度排序只列最长几张图；构件推算占总量超过 1/4 时提示。'],
  ['v20', '2026-12-14', '补漏算构件（璧山、摩洛哥、合肥40号回归）：图注“屋面/墙面檩条设双层拉条”时有编号的拉条也按两层计（规格已写双层/2Φ、或图上已画成两根紧挨的平行线的不再翻倍，说明页上的说明按写明的屋面/墙面范围管）；构件表只写“天沟 详大样”的钢板天沟按平面上 TG/“TG(通长)”标注量长度、读大样板厚，展开宽度图上没有时按参数假设，列为推算；图例样线用线型/颜色区分同一图层上的构件（如虚线=拉条LT、实线=撑杆CG、虚线=隅撑YC），按样线归类，短构件也计；图纸上没有构件表时用同一单体、同类图纸（墙面/屋面/雨篷）中最近那张的表，不再套用别的单体的表；图上没有“4M24”这类个数时，锚栓按柱脚平面上各柱脚编号个数 × 柱脚详图里画的锚栓孔数推算，长度读锚栓示意图上的标注（竖向一串相加+弯钩），列为推算'],
  ['v19', '2026-12-14', '对照合肥40号手工深化清单校准：平面和立面同一位置编号不同（如雨篷立面是系杆、平面写成别的编号）时立面照计、平面那几段列为推算待确认，不再直接删掉；“隅撑/YC”图层上没有编号的短斜线按根数推算隅撑（屋面按刚架梁高、墙面按柱高，长度=√2×(梁高+檩条高/2)），列为推算待确认；图里已单独列出撑杆/套管时，拉条附件只按拉条重的1/10估（端部折件、弯钩）；连接板/加劲肋比例按深化清单实测下调并把门式刚架柱和其他H柱分开（默认 门式刚架柱15%/箱形或框架柱15%/刚架梁17%/其他H梁3%/其他H柱15%），檩条附件比例由12%改为2%'],
  ['v18', '2026-12-14', '门式刚架立面图（GJ-01…每榀只写截面、不写编号）：截面文字配“间距≈截面高”的双线轮廓量梁柱长度，比例由标高推，榀数按平面图编号个数；截面文字带引线时沿引线找构件；柱间支撑/雨篷立面里只写截面的柱和梁按轴号和刚架、屋面平面对照，重复的不重复计，不一致的列入自检；编号带引线（字下划线→折线）时按引线末端所指的构件算；墙檩“一根引线穿几排、每排打斜杠”按有斜杠的各排计；交叉支撑编号写在交点旁时按交叉的两根斜线计；檩条分区表按表格自身的横竖线定范围（上下两张表时一排檩条归覆盖最多的那张），个别跨写的编号只管那一跨，“檩间支撑”层的线按拉条不按檩条；拉条层上的窄长小框（套管）按撑杆推算；编号在、这一跨线漏画的按两侧同排推算；详图放大画（1:20、1:30）的地方按附近尺寸标注换算实长；表格里的编号（如节点选用表）、图签里的图名、改版说明不再当成图上的标注或视图；十字形截面、翼缘不等宽的冷弯檩条能识别；图中写明“双层”、长度已按两道算的拉条，附件比例按 1/4 估（推算项）'],
  ['v17', '2026-12-13', '编号配到虚线、中心线等非构件图层（或别类构件的图层）上、长度又比同编号构件长一倍以上的线，判断为标注配错线，不计入并在自检里列出；屋面次檩需在参数里确认“内板上置”后才计入'],
  ['v16', '2026-12-11', '多栋楼的柱按楼栋分开算：柱底取图中“基础顶”标高，柱顶取楼层/屋面标高（屋面高低不同时取平均）；同一根柱在柱平面和立面/墙面布置图里都出现时按立面画出的实际长度只算一次；构件表里没有数字的编号（XG、SC、ZC、LT、CG、YC）也认；“双层”拉条按两根计；图例“表示拉条LT”的线按该编号；立面中间高度的系杆、支撑不再当成屋面图里的重复；门式刚架斜梁跨屋脊的分段量取修正；屋面次檩看屋面做法：可以一次选多张图（结构图算量，建筑图读屋面做法）；屋面做法里有“次檩”时提示可能是内板上置，需在参数里勾选“确认上置”后，才按每根屋面主檩一道次檩计入（默认截面次檩-1：Q900 内板上置用 Z 形 1.8 厚）'],
  ['v15', '2026-12-11', '构件表与详图互相核对：焊接组合截面按构件详图量梁高和长度，与构件表不一致时按详图并提示；构件表以外写了“编号+规格”的与构件表不一致时列为需核对；门式刚架详图（无编号）按截面文字+双线轮廓识别，比例由标高换算，榀数取平面图编号个数（推算待确认）；锚栓“(12M36)”写法按图上套数计；构件详图里的同编号立面不重复计'],
  ['v14', '2026-12-11', '图例“未注明均为WL1/QL1”（含“为注明”笔误）按编号计入；“2C…口对口”按两根计、“Φ32X2.5+Φ12”组合规格相加；构件表一格多块板的梁合成焊接截面；同一位置梁线和点划线只按梁线算；大样图名不再抢走大平面图的构件，连在一起的几张图按各自正下方图名分开'],
  ['v13', '2026-12-11', '屋面平面图上的柱子编号（如GKZ），柱高改按刚架立面的标高推算（列为推算待确认）；“XG Φ140x5.0”这类编号和规格写在一起的标注也能识别'],
  ['v12', '2026-12-10', '平面图上的柱编号不再误配到梁线上；门洞编号不再推断到墙檩上；按开间标注的檩条按同层同类型分配'],
  ['v11', '2026-12-09', '新增完整性核对（编号去向、视图去向、常见易漏构件模板）；图中提到但没数量的构件给建议值待确认'],
  ['v10', '2026-12-08', '推算出来的量单列“推算待确认”，默认不计入，勾选后才计入'],
];
import { Dwg_File_Type, LibreDwg } from './lib/dist/libredwg-web.js';
import { analyze, flatten, parseSpec, isIdText, canopyOutlines, KIND_NAME, RHO, PI } from './takeoff-core.js';
import { drawingCoverage } from './coverage.js';
import { STEEL_INDEX } from './steel-index.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 1) => (v == null || isNaN(v)) ? '' : Number(v).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
const S = { lib: null, db: null, R: null, file: '', rows: [], over: new Map(), layers: null, selKey: null, proxy: 0, checks: [] };
window.__S = S; // 调试用：无头浏览器读取分析结果

// ---------- 引擎 ----------
(async () => {
  try {
    const base = new URL('./lib/wasm/', import.meta.url).href.replace(/\/$/, '');
    S.lib = await LibreDwg.create(base);
    $('status').textContent = '解析引擎已就绪，请选择 DWG 文件。';
  } catch (e) { $('status').textContent = '解析引擎加载失败：' + e.message; }
})();

const drop = $('drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('on'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('on'); }));
drop.addEventListener('drop', e => { const fs = [...e.dataTransfer.files]; if (fs.length) loadMany(fs); });
$('file').addEventListener('change', e => { const fs = [...e.target.files]; if (fs.length) loadMany(fs); });
// 一次选了多张图：文件名带“结构/结施/钢结构”的（没有就取最大的那张）用来算量，其余的只读文字（屋面做法、墙面做法等说明）
// 几张图一起选、文件名看不出哪张是结构图时：按图里的文字判断（结构布置图、构件表、钢梁钢柱这类字多的是结构图，门窗表、做法、防火分区这类字多的是建筑图）
function structScore(F) { let s = 0; for (const g of F) { if (g.kind !== 'text' || !g.text) continue; const t = g.text;
  if (/结构.{0,8}(布置|平面)图|构件表|材料表|刚架|钢梁|钢柱|檩条|柱间支撑|锚栓|柱脚/.test(t)) s++;
  if (/门窗表|建筑做法|防火分区|散水|踢脚|吊顶|装修|面层|找坡层|保温层/.test(t)) s--; } return s; }

async function loadMany(fs) {
  if (fs.length === 1) { S.extra = []; S.extraNames = []; S.extraCanopy = []; return load(fs[0]); }
  const byName = fs.filter(f => /结构|结施|钢构|钢结构/.test(f.name) && !/建筑|建施/.test(f.name));
  let main = byName.length === 1 ? byName[0] : null;
  S.extra = []; S.extraNames = []; S.extraCanopy = [];
  const got = [];
  for (const f of fs) { if (f === main) continue;
    $('status').textContent = `读取 ${f.name}…`; await new Promise(r => setTimeout(r, 30));
    try { const dwg = S.lib.dwg_read_data(await f.arrayBuffer(), /\.dxf$/i.test(f.name) ? Dwg_File_Type.DXF : Dwg_File_Type.DWG); if (!dwg) continue;
      const db = S.lib.convert(dwg); try { S.lib.dwg_free(dwg); } catch (e) { }
      const F2 = flatten(db); got.push({ f, F2, sc: main ? 0 : structScore(F2) }); } catch (e) { console.warn(f.name, e); } }
  if (!main) { got.sort((a, b) => b.sc - a.sc || b.f.size - a.f.size); main = got.length ? got[0].f : fs[0]; }
  for (const { f, F2 } of got) { if (f === main) continue;
    for (const g of F2) if (g.kind === 'text' && g.text) S.extra.push({ text: g.text, p: g.p, src: f.name });
    // 建筑平面里的雨篷投影（结构图只画一跨典型雨篷时，用来数有几处）
    try { for (const g of canopyOutlines(F2)) S.extraCanopy.push(Object.assign(g, { src: f.name })); } catch (e) { console.warn('canopy', e); }
    S.extraNames.push(f.name); }
  got.length = 0;
  return load(main, true);
}

async function load(f, keepExtra) {
  if (!keepExtra) { S.extra = []; S.extraNames = []; S.extraCanopy = []; }
  if (!S.lib) { $('status').textContent = '解析引擎尚未就绪，请稍候再试。'; return; }
  S.file = f.name.replace(/\.(dwg|dxf)$/i, '');
  $('status').textContent = `读取 ${f.name}（${(f.size / 1048576).toFixed(1)} MB）…`;
  await new Promise(r => setTimeout(r, 30));
  try {
    const buf = await f.arrayBuffer();
    const t0 = performance.now();
    const isDxf = /\.dxf$/i.test(f.name);
    const dwg = S.lib.dwg_read_data(buf, isDxf ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
    if (!dwg) throw new Error('文件无法解析（可能是加密、损坏或不支持的版本）');
    S.db = S.lib.convert(dwg);
    try { S.lib.dwg_free(dwg); } catch (e) { /* 忽略 */ }
    S.proxy = S.db.entities.filter(e => e.type === 'ACAD_PROXY_ENTITY').length;
    $('status').textContent = `已读取 ${S.db.entities.length.toLocaleString()} 个图元，用时 ${((performance.now() - t0) / 1000).toFixed(1)} 秒，正在识别构件…`;
    await new Promise(r => setTimeout(r, 30));
    S.over.clear(); S.layers = null; $('lvBase').value = ''; $('lvRoof').value = '';
    run();
  } catch (e) { console.error(e); $('status').textContent = '解析失败：' + e.message; }
}

function run() {
  const t0 = performance.now();
  S.R = analyze(S.db, Object.assign(S.layers ? { memberLayers: S.layers } : {}, { extraTexts: S.extra || [] }));
  if (!S.layers) S.layers = S.R.memberLayers.slice();
  const L = S.R.levels;
  if ($('lvBase').value === '') $('lvBase').value = L['基础顶'] ?? L['柱底'] ?? L['1F'] ?? 0;
  if ($('lvRoof').value === '' && (L['屋面'] ?? L['柱顶']) !== undefined) $('lvRoof').value = L['屋面'] ?? L['柱顶'];
  const s = S.R.stats;
  $('status').textContent = `识别完成（${((performance.now() - t0) / 1000).toFixed(1)} 秒）：构件编号 ${s.labels} 处，构件表 ${S.R.specMap.size} 条。`;
  renderLayers(); build(); $('rerun').disabled = false; $('xlsx').disabled = false;
}
$('rerun').onclick = () => run();
['lenMode', 'areaMode', 'zf', 'ded', 'lvBase', 'lvRoof'].forEach(id => $(id).addEventListener('change', () => S.R && build()));
['sp2', 'sp2on', 'gut', 'wpDir', 'wpN', 'pi50', 'pi100'].forEach(id => $(id)?.addEventListener('change', () => S.R && build()));
['incQ', 'ek'].forEach(id => $(id)?.addEventListener('change', () => { if (S.R) build(); }));
['sdS', 'sdR', 'conn', 'base', 'bolt', 'bp', 'pa', 'da'].forEach(id => $(id).addEventListener('change', () => S.R && (renderTable(), renderSide())));

function renderLayers() {
  const hits = new Map(S.R.layerHits);
  const all = [...new Set([...S.layers, ...hits.keys()])].sort((a, b) => (hits.get(b) || 0) - (hits.get(a) || 0));
  $('layers').innerHTML = all.map(l => `<span class="chip ${S.layers.includes(l) ? 'on' : ''}" data-l="${esc(l)}" tabindex="0" role="button">${esc(l)} · ${hits.get(l) || 0}</span>`).join('');
  $('layers').querySelectorAll('.chip').forEach(c => c.onclick = () => { const l = c.dataset.l; S.layers = S.layers.includes(l) ? S.layers.filter(x => x !== l) : [...S.layers, l]; c.classList.toggle('on'); });
}

// ---------- 类别 ----------
const isColId = id => /^(G|T|M|K|S|SQ|GK|DZ)?Z\d|^GZ|^KZ|^GKZ|^SQZ|^KFZ/.test(id);
function defaultCat(id, tbl, sp) {
  let base = '';
  const nm = tbl?.name || '';
  if (nm && !/^(简支|连续|两端|组合|铰接|刚接)/.test(nm)) base = nm;
  else if (/^G?KL/.test(id)) base = '钢梁';
  else if (/^G?CL|^CL|^L\d/.test(id)) base = '钢次梁';
  else if (/^GDL|^DL/.test(id)) base = '吊车梁';
  else if (isColId(id)) base = '钢柱';
  else if (/^(C|Z)?QL/.test(id)) base = '墙面檩条';
  else if (/^W?LT/.test(id)) base = '屋面檩条';
  else if (/^ML/.test(id)) base = '门梁';
  else if (/^(SC|ZC|XG|CG)/.test(id)) base = '支撑';
  else base = sp ? (KIND_NAME[sp.kind] || '其他') : '其他';
  if (sp && sp.kind === 'H' && sp.dims.tf >= 14 && !/厚板/.test(base)) base = '厚板' + base;
  if (sp && (sp.kind === 'ROD' || sp.kind === 'PIPE') && /拉条|套管/.test(base) && !/镀锌/.test(base)) base += '（镀锌）';
  return base;
}
function perM(sp) {
  if (!sp) return { w: NaN, s: NaN };
  let s = sp.sPerM;
  if ($('areaMode').value === 'theory' && sp.kind === 'H') { const d = sp.dims; s = (2 * d.h + 4 * d.b - 2 * d.tw) / 1000; }
  return { w: sp.wPerM, s };
}
// 图名标高区间 → 柱长（mm）
function levelSpan(T, id, pt, nm = '') {
  const g = T?.text, B = T?.bldg || '';
  const L0 = S.R.levels, VL0 = S.R.viewLevels || {};
  // 同名图分楼栋：先取“图名@楼栋”的标高
  const VL = new Proxy(VL0, { get: (o, k) => (typeof k === 'string' && B && o[k + '@' + B] !== undefined) ? o[k + '@' + B] : o[k] });
  const sameB = l => (l.title?.bldg || '') === B;
  const RL = (S.R.roofLv || {})[B] || (S.R.roofLv || {})[''];
  const baseB = (S.R.steelBase || {})[B] ?? (S.R.steelBase || {})[''];
  // 楼栋里各楼层平面（非屋面）的梁顶标高
  const floorLv = Object.keys(VL0).filter(k => !/屋面/.test(k) && (B ? k.endsWith('@' + B) : !k.includes('@'))).map(k => VL0[k]);
  // 小楼分层柱平面：按同区域梁平面写的标高（或编号旁“标高：a~b”）定柱底、柱顶
  { const cs = pt && (S.R.colSpanPlan || {})[pt[0] + ',' + pt[1]];
    if (cs && id && isColId(id)) { const bot = cs.bot === 'base' ? (baseB ?? parseFloat($('lvBase').value) ?? 0) : cs.bot, b0 = isNaN(bot) ? 0 : bot;
      if (cs.top > b0) return { len: Math.round((cs.top - b0) * 1000), guess: !cs.exact, txt: cs.exact ? cs.why : `柱底(${cs.bot === 'base' ? '柱底 ' + b0 : '本层楼面 ' + b0})~${cs.why}(${cs.top})` }; } }
  if (id && isColId(id) && /柱/.test(g || '') && /平面|布置/.test(g || '') && !/[~～至]/.test(g || '') && RL) {
    // 柱平面图里的柱：柱底 = 钢柱柱底（短柱顶）；柱顶 = 同编号柱在上层平面再出现时，到中间楼层（拼接处），否则取旁边写的“柱顶标高”，再否则取屋面
    const bot = baseB ?? parseFloat($('lvBase').value);
    const upper = (S.R.pointLabels || []).some(l => l.id === id && sameB(l) && l.title && !/柱/.test(l.title.text) && /屋面/.test(l.title.text));
    const near = pt && (S.R.colTopTexts || []).filter(t => Math.hypot(t.p[0] - pt[0], t.p[1] - pt[1]) < 8000).sort((a, b) => Math.hypot(a.p[0] - pt[0], a.p[1] - pt[1]) - Math.hypot(b.p[0] - pt[0], b.p[1] - pt[1]))[0];
    const fl = floorLv.filter(v => v > bot + 2 && v < RL.eave);
    // 屋面图里标了柱编号、但这根柱没标：说明它不到屋面，只到楼层
    const roofHasCols = (S.R.pointLabels || []).some(l => sameB(l) && isColId(l.id) && /屋面/.test(l.title?.text || '') && !/柱/.test(l.title?.text || ''));
    let top, why;
    if (upper && fl.length) { top = Math.max(...fl); why = '到楼层梁顶（上段在屋面图另计）'; }
    else if (near) { top = near.v; why = '图中“柱顶标高”'; }
    else if (roofHasCols && fl.length) { top = Math.max(...fl); why = '到楼层梁顶（屋面图没有这根柱）'; }
    else { top = RL.avg; why = RL.list.length > 1 ? `屋面平均标高（剖面 ${RL.list.join('/')}）` : '屋面标高'; }
    if (top > bot && !isNaN(bot)) return { len: Math.round((top - bot) * 1000), guess: true, txt: `柱底(${bot})~${why}(${+top.toFixed(3)})` };
  }
  // 梁平面布置图里的柱（点）：柱顶 = 本图梁顶标高；柱底 = 同编号柱所在的下一层平面的梁顶标高，没有就取柱底标高
  const topOf = gg => VL[gg] !== undefined ? VL[gg] : (/屋面/.test(gg) && !/柱/.test(gg) ? (RL?.avg ?? L0['屋面'] ?? S.R.elevMax ?? undefined) : undefined);
  const nTop = pt && (S.R.colNoteTop || {})[pt[0] + ',' + pt[1]];
  if (id && isColId(id) && (topOf(g) !== undefined || nTop) && !/柱/.test(g) && /平面|布置|结构施工图/.test(g)) {
    const spT = S.R.specFor(id, null)?.spec?.text;
    const top = nTop ? nTop.v : topOf(g); // 同一张视图里的同编号柱不算“下层”（几张同名“夹层钢梁布置图”各自是一块夹层时，图名查到的标高可能是别的视图的）
    const sameView = l => T && T.p && l.title.p && l.title.p[0] === T.p[0] && l.title.p[1] === T.p[1];
    const lows = (S.R.pointLabels || []).filter(l => l.id === id && l.title && !sameView(l) && sameB(l) && VL[l.title.text] !== undefined && VL[l.title.text] < top).map(l => VL[l.title.text]);
    // 同编号柱在柱平面图里（从柱底起）：本段从中间楼层开始（拼接处），下段在柱平面图里计
    const inColPlan = (S.R.pointLabels || []).some(l => l.id === id && sameB(l) && /柱/.test(l.title?.text || '') && /平面|布置/.test(l.title?.text || ''));
    const fl = floorLv.filter(v => v < top - 2);
    // 下层平面同一位置有柱（如一层平面 GZ1、二层平面 GZ2）：这根柱站在下层柱顶上，从下层平面标高起算；同一位置没柱但有梁穿过：梁上起柱，也从下层平面标高起算
    const stk = pt && (S.R.colStack || []).find(c => c.p[0] === pt[0] && c.p[1] === pt[1] && c.lv < top);
    const base = baseB ?? parseFloat($('lvBase').value);
    // 下层平面跟本图比过位置、这根柱下面既没柱也没梁（colFree，“free”）：同编号柱虽然下层平面也有（别的位置），这根仍是落地柱，从柱底算
    //   柱编号旁没找到柱截面方框（nosym）、而下层平面没配上的同编号柱远比这些柱少：这些柱基本不可能站在下层同编号柱上，也按落地柱
    // 这根柱和刚架柱在同一位置（刚架详图里这根字母轴有通高柱、平面编号靠着这根轴线）：是同一根柱，全高按刚架柱；
    //   截面图上没写明哪个管全高：暂按两者中重的那个算全高（保守），截面冲突放红框；平面柱较轻时，平面这一段不再另算
    let of = pt && (S.R.colOnFrame || []).find(c => c.p[0] === pt[0] && c.p[1] === pt[1] && c.title === g);
    // 本图梁顶比刚架详图这一轴最高的柱顶还高出 1 m 以上（如上层夹层 8.9 m、各榀刚架这根柱最高只到 6 m）：不可能是同一根柱，不按刚架柱去重
    if (of) { const t1 = nTop ? nTop.v : topOf(g), b1 = baseB ?? parseFloat($('lvBase').value); if (t1 !== undefined && (t1 - (isNaN(b1) ? 0 : b1)) * 1000 > (of.frameLenMax || of.frameLen) + 1000) of = null; }
    if (of) { const fsp = parseSpec(of.frameSpec), msp = S.R.specFor(id, null)?.spec;
      // 刚架详图这一轴的柱分上下段（下段方管/厚板 H、上段 H 型钢）：平面柱截面和其中一段相同 → 就是刚架柱的那一段，已在刚架里算过
      const seg = msp && (of.allSpecs || []).find(t => { const q = parseSpec(t); return q && (q.text === msp.text || (Math.abs(q.wPerM - msp.wPerM) < 0.01 * msp.wPerM && q.kind === msp.kind)); });
      if (seg) return { len: of.frameLen, guess: true, sup: 'FD', onFrame: Object.assign({}, of, { seg }), frameDup: true, txt: `与刚架柱同一位置（${of.axis} 轴），刚架详图这根柱有一段就是 ${seg}` };
      const heavier = msp && fsp && msp.wPerM > fsp.wPerM;
      // 夹层平面写了这根柱到夹层梁顶的截面（和刚架详图这一轴柱的截面不同）：按图分段——柱底到本图梁顶按本图截面，以上按刚架详图的截面（刚架那根相应截短）
      { const t0 = nTop ? nTop.v : topOf(g), b0 = baseB ?? parseFloat($('lvBase').value), bb = isNaN(b0) ? 0 : b0;
        if (msp && t0 !== undefined && t0 > bb + 1 && (t0 - bb) * 1000 < of.frameLen - 1000) { const Lp = Math.round((t0 - bb) * 1000);
          return { len: Lp, guess: true, sup: 'F', onFrame: Object.assign({}, of, { part: Lp }), frameDup: false, txt: `与刚架柱同一位置（${of.axis} 轴）、截面和刚架详图（${of.frameSpec}）不同：按图分段，柱底(${bb})~${nTop ? '本图说明的梁顶' : '本图梁顶'}(${t0}) 按本图截面，以上按刚架详图` }; } }
      return { len: of.frameLen, guess: true, sup: heavier ? 'F' : 'FD', onFrame: of, frameDup: !heavier, txt: `与刚架柱同一位置（${of.axis} 轴，刚架详图柱 ${of.frameSpec} 全高 ${of.frameLen}mm）` }; }
    const cf = pt && (S.R.colFree || []).find(c => c.p[0] === pt[0] && c.p[1] === pt[1]);
    const loCnt = cf ? (S.R.pointLabels || []).filter(l => l.id === id && sameB(l) && cf.los.includes(l.title?.text)).length : 0;
    const stCnt = cf ? (S.R.colStack || []).filter(c => c.id === id && c.title === cf.title && !c.onBeam).length : 0;
    const nsCnt = cf ? (S.R.colFree || []).filter(c => c.id === id && c.title === cf.title && c.why === 'nosym').length : 0;
    const free0 = !!cf && !inColPlan && (cf.why === 'free' || (cf.why === 'nosym' && loCnt - stCnt <= 0.2 * nsCnt)); // 下层没配上的同编号柱远少于这些柱：绝大多数只能是落地柱
    const bot = stk ? stk.lv : lows.length && !free0 ? Math.max(...lows) : (inColPlan && fl.length && /屋面/.test(g) ? Math.max(...fl) : (isNaN(base) ? 0 : base));
    const fr = !stk && !lows.length && !(inColPlan && fl.length && /屋面/.test(g)) && pt && (S.R.colFree || []).find(c => c.p[0] === pt[0] && c.p[1] === pt[1]);
    if (top > bot) return { len: Math.round((top - bot) * 1000), guess: true, sup: stk ? (stk.onBeam ? 'B' : 'C') : '', txt: `${stk ? (stk.onBeam ? `梁上起柱（「${stk.below}」同一位置没有柱、有梁 ${stk.belowId}${stk.amb ? `；这个位置附近写了 ${stk.amb.join('、')} 几种梁顶标高，分不清归哪条，取低的 ${stk.lv}（柱更长、偏保守），请核对` : ''}）` : `下层柱顶（「${stk.below}」同一位置有 ${stk.belowId}）`) : lows.length && !free0 ? '下层平面梁顶' : bot > 1 ? '楼层梁顶（下段在柱平面图计）' : '柱底'}(${bot})~${nTop ? '本图说明的梁顶' : VL[g] !== undefined ? '本图梁顶' : (RL?.list?.length > 1 ? `屋面平均标高（剖面 ${RL.list.join('/')}）` : '屋面标高')}(${+(+top).toFixed(3)})${fr ? (fr.why === 'nosym' ? '；柱编号旁没找到柱截面方框，没法判断下层同一位置有没有柱，暂按落地' : `；下层平面「${fr.los.join('、')}」同一位置没找到柱，也没有梁穿过，暂按落地`) : ''}` , free: !!fr };
  }
  const m = g && g.match(/([^\s~～至]+?)\s*[~～至]\s*([^\s~～至]+?)柱/);
  if (!m) { // 柱平面图没写标高范围：按 柱底标高 → 柱顶/屋面标高
    if (!g || !/柱/.test(g) || /梁|檩|支撑|立面|剖面|柱脚|地脚螺栓|预埋螺栓/.test(g) || T?.detail || /节点|详图|大样|示意|构件图/.test(g)) return null; // 节点/详图里的编号不按标高算柱长
    if (!isColId(id) && (!/柱/.test(nm) || /支撑|拉条|系杆|撑杆|隅撑|梁|檩/.test(nm))) return null; // 柱平面图里标的支撑（ZC）、系杆等不是柱，不按柱高算
    const a = parseFloat($('lvBase').value), b = parseFloat($('lvRoof').value);
    if (isNaN(a) || isNaN(b) || b <= a) return null;
    return { len: Math.round((b - a) * 1000), guess: true, txt: `柱底(${a})~柱顶(${b})` };
  }
  const L = S.R.levels, val = tok => {
    const n = tok.match(/-?\d+\.\d+/); if (n) return { v: parseFloat(n[0]), guess: false };
    if (/基础/.test(tok)) return { v: parseFloat($('lvBase').value), guess: L['基础顶'] === undefined };
    if (/屋面|屋顶/.test(tok)) return { v: parseFloat($('lvRoof').value), guess: !!L._roofGuessed };
    if (L[tok] !== undefined) return { v: L[tok], guess: false };
    return null;
  };
  const a = val(m[1]), b = val(m[2]); if (!a || !b || isNaN(a.v) || isNaN(b.v) || b.v <= a.v) return null;
  return { len: Math.round((b.v - a.v) * 1000), guess: a.guess || b.guess, txt: `${m[1]}(${a.v})~${m[2]}(${b.v})` };
}

// 无编号线按图层名判断构件类型
function layerType(layer, R, sub, sheet) {
  const T = [[/拉条|檩间支撑|檩间撑|LT-?LINK/i, '拉条（无编号）', '拉条', /拉条/, 'Φ12'], [/撑杆|CG\b/i, '撑杆（无编号）', '撑杆', /撑杆/, 'L50X4'], [/隅撑|^Y-/i, '隅撑（无编号）', '隅撑', /隅撑/, 'L50X4']];
  // 拉条层的线再按画法细分（见 rodSplit）：直拉条、斜拉条、撑杆（画成窄长框）；构件表里有对应名称就取它的规格
  const SUB = { '直': ['直拉条（无编号）', '拉条', [/直拉条/, /^(?!.*斜).*拉条/, /拉条/], 'Φ12'], '斜': ['斜拉条（无编号）', '拉条', [/斜拉条/, /拉条/], 'Φ12'], '杆': ['撑杆（无编号）', '撑杆', [/撑杆/], 'L50X4'] };
  // 同一张图纸上的构件表优先（屋面图、墙面图各有自己的“檩间拉条/撑杆”规格）
  const all = [...R.specMap].flatMap(([k, vs]) => vs.filter(v => v.spec).map(v => ({ ...v, tbId: k })));
  // 本图纸没有表时，按“同单体、同类图纸、最近”的顺序找（R.sheetRank）
  const rk = sheet !== undefined && sheet >= 0 && R.sheetRank ? new Map(R.sheetRank(sheet).map((j, i) => [j, i])) : null;
  const tbl = sheet !== undefined && sheet >= 0 ? (rk ? all.slice().sort((a, b) => (rk.get(a.sheet) ?? 1e9) - (rk.get(b.sheet) ?? 1e9)) : [...all.filter(v => v.sheet === sheet), ...all.filter(v => v.sheet !== sheet)]) : all;
  for (const [re, id0, cat0, nm, dft0] of T) { if (!re.test(layer)) continue;
    const S2 = cat0 === '拉条' && sub && SUB[sub];
    const [id, cat, nms, dft] = S2 || [id0, cat0, [nm], dft0];
    let hit = null; const same = sheet !== undefined && sheet >= 0 ? tbl.filter(v => v.sheet === sheet) : [];
    for (const pool of [same, tbl]) { for (const n of nms) { hit = pool.find(v => n.test(v.name || '')); if (hit) break; } if (hit) break; }
    return { id, cat, tbId: hit ? hit.tbId : null, spec: hit ? hit.spec : parseSpec(dft), why: hit ? `规格取图上构件表里的同类构件（${hit.name ? hit.name + ' ' : ''}${hit.spec.text}）` : `图上没写规格，按常用 ${dft} 估，请核对` }; }
  return null;
}
// 拉条层（同一视图、同一图层）的无编号线按画法分：成对平行、间距 ≤250、长度 ≤2.5 m、互相重叠的两条短线是撑杆（套管）画成的窄长框，一对算一根；
// 框两头 ≤250 的短线不计；其余斜线是斜拉条，横平竖直的是直拉条
function rodSplit(list) {
  const out = new Map(); const ang = u => Math.atan2(u.p1[1] - u.p0[1], u.p1[0] - u.p0[0]);
  const used = new Set();
  for (let i = 0; i < list.length; i++) { const a = list[i]; if (used.has(a) || a.len > 2500 || a.len <= 250) continue;
    const aa = ang(a), ux = Math.cos(aa), uy = Math.sin(aa);
    const ta = [a.p0[0] * ux + a.p0[1] * uy, a.p1[0] * ux + a.p1[1] * uy].sort((x, y) => x - y);
    for (let j = i + 1; j < list.length; j++) { const b = list[j]; if (used.has(b) || b.len > 2500 || b.len <= 250) continue;
      let da = Math.abs(ang(b) - aa) % Math.PI; da = Math.min(da, Math.PI - da); if (da > 0.05) continue;
      const off = Math.abs(-(b.p0[0] - a.p0[0]) * uy + (b.p0[1] - a.p0[1]) * ux); if (off > 250 || off < 20) continue;
      const tb = [b.p0[0] * ux + b.p0[1] * uy, b.p1[0] * ux + b.p1[1] * uy].sort((x, y) => x - y);
      const ov = Math.min(ta[1], tb[1]) - Math.max(ta[0], tb[0]); if (ov < 0.7 * Math.min(a.len, b.len)) continue;
      used.add(a); used.add(b); out.set(a, '杆'); out.set(b, 'skip'); break; } }
  for (const u of list) { if (out.has(u)) continue; if (u.len <= 250) { out.set(u, 'skip'); continue; }
    let a = Math.abs(ang(u)) % Math.PI; a = Math.min(a, Math.PI - a); out.set(u, (a > 0.1 && Math.abs(a - Math.PI / 2) > 0.1) ? '斜' : '直'); }
  return out;
}
// ---------- 清单行 ----------
function build() {
  const R = S.R, mode = $('lenMode').value, zf = +$('zf').value || 1, ded = +$('ded').value || 0;
  const map = new Map();
  const add = (key, base) => { let r = map.get(key); if (!r) { r = Object.assign({ key, n: 0, pieces: [], pts: [], colEnds: 0, beamEnds: 0 }, base); map.set(key, r); } return r; };
  const gname = t => t ? (t.bldg ? `${t.text}（${t.bldg}）` : t.text) : '（未归属图名）';
  for (const p of R.pieces) {
    const grp = gname(p.title), tb = R.specFor(p.id, p.sheet);
    let L = mode === 'clear' ? p.clearLen : mode === 'axis' ? p.axisLen : p.len;
    const ce = p.ends.filter(e => e === 'col').length, be = p.ends.filter(e => e === 'beam').length;
    if (mode !== 'drawn' && !p.detLen) L -= ded * ce;
    if (tb?.spec?.kind === 'Z') L *= zf;
    L = Math.round(L / 5) * 5;
    const HOW = { double: '编号旁双线轮廓（成对平行线）识别的长度', same: '“余同”：按标注那根线的图层、方向、长度，在本图找到的同类线', x: '交叉支撑：编号在两根斜线交点上，按两根斜线计', range: '按“x~x轴”范围标注，引线所指那一排，每跨一根', leader: '按引线所指那一排、所在那一跨', single: '编号旁最近的单根构件线', bay: '编号写在图顶部：该跨（或 x~x 轴几跨）里所有没有自己编号的水平墙檩都按此编号', tick: '引线上打斜杠：斜杠所在的每一排、引线所在那一跨按此编号', gap: '编号写在这一跨，但这一跨图上漏画了构件线：按同一排两侧同编号构件的长度推算' };
    if (p.conflictQ) { const r = add(`L|${grp}|${p.id}|${L}|conflictQ`, { grp, id: p.id, tb, spec: tb?.spec, specText: tb?.spec?.text || '', mat: tb?.mat || '', remark: p.conflictQ, len: L, st: 'q', inc: true });
      r.n++; r.pieces.push(p); r.colEnds += ce; r.beamEnds += be; continue; }
    const r = add(`L|${grp}|${p.id}|${L}|${p.how || ''}|${p.elevLow ? 'low' : ''}${p.elevOwn ? '|own' : ''}${p.canopyTie ? '|yp' : ''}`, { elevLow: !!p.elevLow, elevOwn: !!p.elevOwn, canopyTie: !!p.canopyTie, catFix: p.canopyTie ? '雨篷系杆' : undefined, grp, id: p.id, tb, spec: tb?.spec, specText: tb?.spec?.text || '', mat: tb?.mat || '', remark: p.how ? HOW[p.how] : (p.detLen ? '长度按构件详图' + (tb?.remark ? '；' + tb.remark : '') : (tb?.remark || '')), len: L, st: p.how && p.how !== 'x' && p.how !== 'tick' ? 'q' : 'ok', inc: true, detail: !!p.title?.detail }); // 交叉支撑：编号就写在两根斜线交点上，是直接标注，不算推算
    if (p.canopyTie && !/雨篷系杆/.test(r.remark || '')) r.remark = (r.remark ? r.remark + '；' : '') + '在平面图里雨篷梁围出的范围内、和雨篷梁垂直，按雨篷系杆归类';
    r.n++; r.pieces.push(p); r.colEnds += ce; r.beamEnds += be;
  }
  for (const l of R.pointLabels) {
    const grp = gname(l.title), tb = R.specFor(l.id, l.sheet);
    const base = /柱脚|地脚螺栓|预埋螺栓/.test(grp);
    const nmL = tb?.name || defaultCat(l.id, tb, tb?.spec);
    const sp = levelSpan(l.title, l.id, l.p, nmL);
    let st = 'x', remark = '图上没找到这个编号对应的构件线，请输入长度', len = null, inc = false;
    // 编号带引线、引线终点却没落在同类构件上：说明它指的是已经画出的某根（某几根）构件，只是指不准是哪根——不另加根数，也不按别的构件推长度
    if (l.leadMiss) remark = `编号带引线，但引线终点落在${l.leadMiss.layer ? `「${l.leadMiss.layer}」图层的线上` : '空白处'}，没指到同类构件线；图上也没画这个编号的适用范围，没法确定是哪几根，按图上画的构件原规格计，这个编号没有另加根数，请核对`;
    if (base) { st = 'info'; inc = true; remark = '柱脚平面：用于计算柱脚底板、锚栓等小件，柱身长度按各层柱平面计'; }
    else if (sp) { st = sp.guess ? 'q' : 'ok'; len = sp.len; inc = true; remark = `柱长按标高 ${sp.txt} 计算${sp.guess ? '（标高为推算值，请核对）' : ''}`; }
    else if (l.brk && !isColId(l.id) && !/柱/.test(nmL) && tb?.spec?.wPerM) { st = 'q'; len = l.brk.len; inc = true; remark = `编号写在轴线上、旁边没画单独的构件线：长度按文字两侧最近、和它垂直的构件（${l.brk.a} 到 ${l.brk.b}）之间的距离推算，请核对`; }
    else if (/支撑|系杆|拉条|撑杆/.test(nmL) && R.pieces.some(p => p.id === l.id)) { st = 'dup'; remark = '平面图里只画了支撑符号、没画构件线：这个编号按立面图里画的构件计，这里不重复计'; }
    const r = add(`P|${grp}|${l.id}|${tb?.spec?.text || ''}|${len}|${sp?.sup || ''}`, { grp, id: l.id, tb, spec: tb?.spec, specText: tb?.spec?.text || '', mat: tb?.mat || '', remark, len, st, inc, colBase: base, detail: !!l.title?.detail, bldg: l.title?.bldg || '', colPlan: /柱/.test(l.title?.text || '') && /平面|布置/.test(l.title?.text || ''), flPlan: !/柱/.test(l.title?.text || '') && !/屋面/.test(l.title?.text || '') && (S.R.viewLevels || {})[l.title?.text] !== undefined });
    if (sp?.onFrame) { r.onFrame = sp.onFrame; r.frameDup = !!sp.frameDup; }
    if (l.leadMiss && st === 'x') r.leadMiss = true;
    r.n++; r.pts.push(l.p); if (sp?.free) r.colFree = true;
  }
  // 同一张图里同编号的其余几处量不到两侧构件（如雨篷只在支撑那几跨画了边系杆）：长度按同图同编号已推算出来的中位数
  for (const r of map.values()) { if (r.st !== 'x' || r.leadMiss || !r.tb?.spec?.wPerM || isColId(r.id)) continue;
    const ls = [...map.values()].filter(o => o !== r && o.id === r.id && o.grp === r.grp && o.st === 'q' && o.len && /编号写在轴线上/.test(o.remark || '')).flatMap(o => Array(o.n).fill(o.len)).sort((a, b) => a - b); if (!ls.length) continue;
    r.len = ls[Math.floor(ls.length / 2)]; r.st = 'q'; r.inc = true; r.remark = `编号写在轴线上、旁边没画构件线，两侧也没有可量的构件：长度按同图同编号已推算的 ${ls.length} 根的中位数 ${r.len} mm 估，请核对`; }
  // 还量不到长度的（如图边上只写了编号的檩条 ZLT4）：长度按同一张图里同字母前缀、已量到长度的构件（ZLT1、ZLT1a…）的中位数估，推算
  for (const r of map.values()) { if (r.st !== 'x' || r.leadMiss || !r.tb?.spec?.wPerM || isColId(r.id)) continue; const pre = (/^[A-Z]+/.exec(r.id) || [''])[0]; if (pre.length < 2) continue;
    const src = [...map.values()].filter(o => o !== r && o.grp === r.grp && o.id !== r.id && (/^[A-Z]+/.exec(o.id) || [''])[0] === pre && (o.st === 'ok' || o.st === 'q') && o.len > 0 && o.n > 0);
    const ls = src.flatMap(o => Array(Math.min(o.n, 500)).fill(o.len)).sort((a, b) => a - b); if (ls.length < 3) continue;
    r.len = ls[Math.floor(ls.length / 2)]; r.st = 'q'; r.inc = true; r.remark = `图上量不到这根构件的线：长度按同图同类构件（${[...new Set(src.map(o => o.id))].slice(0, 4).join('、')}）长度的中位数 ${r.len} mm 估，请核对`; }
  const rodSub = new Map();
  { const byK = new Map(); for (const u of R.unlabeled) { if (u.inferId || !layerType(u.layer, R) || layerType(u.layer, R).cat !== '拉条' || !u.p0 || !u.p1) continue; const k = gname(u.title) + '|' + u.layer; if (!byK.has(k)) byK.set(k, []); byK.get(k).push(u); }
    for (const list of byK.values()) for (const [u, c] of rodSplit(list)) rodSub.set(u, c); }
  for (const u of R.unlabeled) {
    const grp = gname(u.title);
    if (u.inferId) {
      const tb = R.specFor(u.inferId, u.sheet);
      let L, n, remark;
      if (u.zone) { n = Math.max(1, u.bays || 1); const isZ = tb?.spec?.kind === 'Z';
        if (u.lap) { L = u.len / n + u.lap; remark = `按檩条分区表定编号；每跨加搭接 ${u.lap} mm`; }
        else if (isZ) { L = u.len / n * zf; remark = `按分区/轴线范围定编号；图中无搭接长度，Z 型连续檩条按系数 ${zf} 估搭接`; }
        else { L = u.len / n; remark = '按分区/轴线范围定编号'; } }
      else if (u.canopyB) { n = 1; L = u.len * (tb?.spec?.kind === 'Z' ? zf : 1); remark = `系杆图层上没编号、成束平行（间距 ≤2.5 m）的线，判为平面里画出的雨篷檩条，按雨篷檩条图的标准檩条 ${u.inferId} 计${tb?.spec?.kind === 'Z' ? `，Z 型连续檩条按系数 ${zf} 估搭接` : ''}（推算：平面图上画了就按平面算，和雨篷檩条布置图是否同一处拿不准时按量多的计）`; }
      else { n = 1; L = u.len * (tb?.spec?.kind === 'Z' ? zf : 1); remark = u.explicit ? `图中说明“${u.def.text.slice(0, 30)}”${tb?.spec?.kind === 'Z' ? `；Z 型连续檩条按系数 ${zf} 计搭接` : ''}` : '无编号，按同图层相邻已标注构件推断编号'; }
      L = Math.round(L / 5) * 5;
      const r = add(`I|${grp}|${u.inferId}|${L}`, { grp, id: u.inferId, tb, spec: tb?.spec, specText: tb?.spec?.text || '', mat: tb?.mat || '', remark, len: L, st: (u.explicit || (u.zone && u.lap)) ? 'ok' : 'q', inc: true }); // 檩条分区表写明了编号和搭接长度：按表计，不算推算
      r.n += n; r.pieces.push(u); continue;
    }
    // 图层名表明构件类型（拉条、撑杆、隅撑）的无编号线：不套“未注明檩条/梁”的规格，按该类型取规格（图上构件表有同类就用它，否则用常用规格），作为推算项
    const sub = rodSub.get(u); if (sub === 'skip') continue;
    const lt = layerType(u.layer, R, sub, u.sheet);
    const sp = lt ? lt.spec : (u.def && !u.def.id ? u.def.spec : null); // “未注明均为WL1”只管同类构件线（图层对得上的已按编号计入），别的图层的线不套用
    // 图中注明拉条“双层”（上下翼缘各一道），平面上只画一根线：按两层计
    // 图中注明拉条“双层”的翻倍统一放在后面按范围（屋面/墙面/雨篷）、画法（是否已画成两根）判断，这里不先翻倍
    const dbl = null;
    const r = add(`U|${grp}|${u.layer}|${lt ? lt.id : ''}|${sp?.text || ''}`, { grp, id: lt ? lt.id : '未注明', tbId: lt?.tbId, tb: null, spec: sp, specText: sp?.text || '', mat: '', catFix: lt?.cat,
      remark: (lt ? `图层「${u.layer}」上没有编号的${lt.cat}线，${lt.why}` : sp ? `图层 ${u.layer}，按图中“未注明”说明取规格` : `图层 ${u.layer}，无编号无规格`) + (dbl ? `；图中注明“${dbl.text.slice(0, 24)}”，按上下两层计（长度×2）` : ''), len: 0, st: 'q', inc: !!sp && (!!lt || /梁|檩/.test(grp)) });
    r.n = 1; r.len += Math.round(u.len) * (dbl ? 2 : 1); if (dbl) r.dbl = true; r.pieces.push(u);
  }
  // 拉条层上画成窄长框的撑杆（套管）：一个框一根，按构件表里的“撑杆”规格，作为推算项
  for (const t of (R.struts || [])) { const grp = gname(t.title); const lt = layerType(t.layer, R, '杆', t.sheet) || layerType('撑杆', R, undefined, t.sheet);
    const r = add(`U|${grp}|${t.layer}|撑杆框|${lt?.spec?.text || ''}`, { grp, id: '撑杆（无编号）', tbId: lt?.tbId, tb: null, spec: lt?.spec, specText: lt?.spec?.text || '', mat: '', catFix: '撑杆',
      remark: `图层「${t.layer}」上画成窄长框（套管）的撑杆，一个框算一根，${lt?.why || ''}`, len: 0, st: 'q', inc: !!lt?.spec });
    r.n = 1; r.len += t.len; r.pieces.push(t); r.remark = r.remark.replace(/(，共 \d+ 个)?$/, `，共 ${r.pieces.length} 个`); }
  // 门式刚架详图/刚架立面图（无编号，按截面文字 + 双线轮廓识别）：长度按比例换算，榀数按平面图中的刚架编号个数
  //   截面文字配上了“间距≈截面高”的两条轮廓线、并且平面图里数到了榀数 → 直接计入；否则作为待确认
  for (const f of (R.frameParts || [])) { if (!f.len) continue; const grp = gname(f.title); const nF = f.n || 1;
    const d = f.spec.dims || {}, H0 = d.h || d.hs || 0;
    const cat = f.brace ? (f.outside ? '雨篷拉杆' : f.spec.kind === 'PIPE' ? '系杆' : '支撑') : f.canopy ? '雨篷梁' : ((d.tf || 0) >= 14 ? '厚板' : '') + (f.vert ? '刚架柱' : '刚架梁');
    // 截面文字写明了的构件都计入（只是图上画的高/宽和文字对不上的，计入并在自检里提示核对）；平面图里数不到榀数的才待确认
    const sure = f.n > 0;
    let remark = f.brace
      ? `刚架立面里${f.outside ? '刚架柱外侧挂外挑梁的斜拉杆（按雨篷拉杆归类）' : '单线画的' + cat}：${f.how === '交叉撑' ? '文字写在交叉撑中间，配交叉的两根斜线' : f.how === '引线' ? '文字用引线指着这根杆件（双线画的圆管按一根计）' : '文字顺着线写，配这根线'}（${f.nLines} 根），按图上比例 1:${f.scale} 倍量长度`
      : `刚架立面没有构件编号：按截面文字旁的双线轮廓量长度（图上比例 ${f.scale} 倍）${f.weak ? '；这根柱是侧面画的（只看到翼缘宽和腹板线）' : ''}${f.jumps ? '；中间被别的构件挡住的一段已按两边对齐的轮廓连上' : ''}`;
    if (f.how === '十字柱') remark = `十字形组合柱下段（截面写两行，带“+”的那个 H 图上不另画轮廓）：长度按柱底到柱身上第一道楼层梁的高度推算，请按柱详图核对起止标高`;
    if (f.fromBase) remark = `${f.frame} 的详图只画了不同的那一段，其余写“见${f.fromBase}”：这根按 ${f.fromBase} 立面量的（${f.vert ? '本图没在这根轴线上重画柱' : '本图没重画这根梁'}）`;
    if (f.outside && !f.brace) remark += `；这段在刚架柱外侧（外挑梁${f.canopy ? '，挂着斜拉杆或构件表叫雨篷梁，按雨篷梁归类' : ''}）`;
    if (f.sameAs) { const u = R.frameDupIds?.[f.sameAs]; remark += `；平面图里标的 ${f.sameAs}（构件表：${u?.name || ''} ${u?.spec || ''}，${u?.n || ''} 处）就是这批外挑梁，按刚架立面计（立面写得更细：变截面段、个别榀改过的截面），平面图的 ${f.sameAs} 不重复计`; }
    remark += f.n ? `；榀数取平面图中 ${f.frame} 出现 ${f.n} 次` : '；平面图里没找到榀数，按 1 榀，请核对';
    if (!f.brace && f.lev !== 2) remark += `；图上画的构件高约 ${f.depth}，和截面文字（高 ${H0}）对不上，请核对`;
    const r = add(`F|${grp}|${f.frame}|${f.spec.text}|${f.len}|${f.vert ? 'v' : 'b'}${f.how === '十字柱' ? '|x' : ''}${f.crane ? '|c' : ''}`, { grp, id: f.frame, tb: null, spec: f.spec, specText: f.spec.text, mat: '', len: f.len, st: sure && f.how !== '十字柱' ? 'ok' : 'q', inc: true, frame: true, craneCol: f.crane || undefined, catFix: cat, remark, tbd: f.how === '十字柱' || undefined, tbdOff: f.how === '十字柱' ? '' : undefined });
    r.n += nF; }
  // 图名写明“X轴”的立面布置图里只写截面、没有编号的构件（门式支撑梁和附加柱、托架梁、雨篷柱、外挑梁……）：
  //   按截面文字旁的双线轮廓量长度；和刚架立面重复的柱不重复计；平面图里同样的外挑梁线、剖面图配的拉杆按推算列出（待确认）
  for (const q of (R.secParts || [])) { if (!q.len || !q.spec) continue; const grp = gname(q.title);
    const r = add(`S|${grp}|${q.cat}|${q.spec.text}|${q.len}|${q.st}|${q.id || ''}`, { grp, id: q.id || (q.infer ? '无编号（推算）' : '无编号'), tb: null, spec: q.spec, specText: q.spec.text, mat: '', len: q.len, st: q.st, inc: q.st !== 'dup', catFix: q.cat,
      remark: q.how || (`立面图里没有构件编号，按截面文字“${q.text}”旁的双线轮廓量长度（图上比例 ${q.scale || 1} 倍）` + (q.note ? '；' + q.note : '') + (q.lev && q.lev !== 2 ? `；图上画的构件高约 ${q.depth}，和截面文字对不上，请核对` : '')) });
    if (q.infer) r.remark = q.note;
    r.n += q.n || 1; }
  // 柱上另加的截面（柱旁竖写的“+T400x250x6x10”、十字柱的“+H500x250x8x14”）：加的这段单列，长度从柱底量到上方第一根横向构件的上皮（推算）；
  //   对上了刚架柱的，整根柱跟着归“T型柱 / 十字柱”（深化清单按整根柱分类）；十字柱写的主截面和刚架立面不一样时，下段按十字柱主截面计、上段按刚架立面
  for (const a of (R.addOns || [])) {
    const grp = gname(a.title), cat = a.kind === 'T' ? 'T型柱' : '十字柱', nA = a.n || 1;
    const r = add(`ADD|${grp}|${a.text}|${a.len}`, { grp, id: a.kind === 'T' ? '柱上加T' : '十字柱加H', tb: null, spec: a.spec, specText: a.spec.text, mat: '', len: a.len, st: 'q', inc: true, catFix: '附加柱', tcol: a.kind,
      remark: `柱旁竖写“+${a.text}”：这段${a.how}，按图量 ${a.len}（推算）；${a.host ? `整根柱归“${cat}”` : '刚架立面里没对上这根柱'}` });
    r.n += nA; r.pts.push(a.p);
    if (a.host) {
      const hk = `F|${gname(a.host.title)}|${a.host.frame}|${a.host.text}|${a.host.len}|v`, hr = map.get(hk);
      if (!hr || hr.n < nA) { r.remark += `；${a.host.frame} 刚架 ${a.host.grid} 轴的柱没找到可改归的数量，柱身仍在“钢柱”里`; continue; }
      hr.n -= nA;
      const split = a.main?.spec && hr.spec && Math.abs(a.main.spec.wPerM - hr.spec.wPerM) / hr.spec.wPerM > 0.03 && a.host.len >= a.len + 2000 && a.seg !== 'upper';
      const base0 = { grp: hr.grp, id: hr.id, tb: null, mat: '', st: hr.st, inc: true, frame: true, catFix: hr.catFix, tcol: a.kind };
      if (split) {
        add(`${hk}|${cat}|上段`, Object.assign({}, base0, { spec: hr.spec, specText: hr.specText, len: a.host.len - a.len,
          remark: `${hr.remark}；这根柱下段是十字柱（${a.main.text}＋${a.text}，长 ${a.len}），上段按刚架立面 ${a.host.text} 计（${a.host.len}−${a.len}）` })).n += nA;
        add(`${hk}|${cat}|下段`, Object.assign({}, base0, { spec: a.main.spec, specText: a.main.spec.text, len: a.len, st: 'q',
          remark: `十字柱下段：主截面按柱旁写的“十字柱：${a.main.text}”，长度同加的 ${a.text}（推算）` })).n += nA;
      } else add(`${hk}|${cat}`, Object.assign({}, base0, { spec: hr.spec, specText: hr.specText, len: hr.len,
          remark: `${hr.remark}；这根柱上另加 ${a.text}（见“${r.id}”行），整根柱归“${cat}”` })).n += nA;
    } else if (a.main?.spec) { // 刚架立面里没量到这根柱（柱旁只写了“十字柱：…”）：主截面按同一段长度计
      add(`ADDM|${grp}|${a.main.text}|${a.len}`, { grp, id: '十字柱（主截面）', tb: null, spec: a.main.spec, specText: a.main.spec.text, mat: '', len: a.len, st: 'q', inc: true, catFix: '刚架柱', tcol: 'X',
        remark: `${a.frame ? a.frame + ' 刚架里' : ''}这根柱只写了“十字柱：${a.main.text}”，刚架立面没另外量到：主截面按加的 ${a.text} 同样的长度计（推算）` }).n += nA;
    }
  }
  // 隅撑：隅撑图层上没有编号的示意短线，一处一根，短线跨在梁/柱上的按两侧各一根；
  //   图上只画示意长度，实长按 45° 斜撑估：√2 ×（所撑的梁或柱截面高 + 檩条高的一半），截面高取本图纸刚架梁/柱按长度加权的中位数（推算待确认）
  if ((R.flyBr || []).length) {
    const rows0 = [...map.values()].filter(r => r.spec?.dims && r.st !== 'x' && r.st !== 'dup' && (r.n || 0) > 0 && r.len);
    const wMed = list => { const a = list.map(r => [r.spec.dims.h || 0, (r.n || 1) * r.len]).filter(x => x[0] >= 150).sort((x, y) => x[0] - y[0]); const tot = a.reduce((s, x) => s + x[1], 0); let acc = 0; for (const x of a) { acc += x[1]; if (acc >= tot / 2) return x[0]; } return 0; };
    const isC = r => isColId(r.id) || /柱/.test(r.catFix || '');
    const Hs = rows0.filter(r => /^(H|H2)$/.test(r.spec.kind));
    // 屋面隅撑撑在刚架梁（屋面梁）上：先取刚架/钢架立面里的梁和变截面梁，没有再取全部H梁
    const raf = Hs.filter(r => !isC(r) && (r.frame || /刚架|钢架|屋面梁/.test((r.catFix || '') + r.grp) || r.spec.dims.hs));
    const hBeam = wMed(raf) || wMed(Hs.filter(r => !isC(r))) || 600, hCol = wMed(Hs.filter(isC)) || 500, hPur = wMed(rows0.filter(r => /^(C|Z)$/.test(r.spec.kind))) || 200;
    for (const t of R.flyBr) { const grp = gname(t.title), tt = t.title?.text || '';
      const wall = /墙|立面/.test(tt) && !/屋面/.test(tt), h = wall ? hCol : hBeam, Lr = Math.round(Math.SQRT2 * (h + hPur / 2) / 10) * 10;
      const lt = layerType('隅撑', R, undefined, t.sheet);
      const r = add(`U|${grp}|${t.layer}|隅撑短线|${lt?.spec?.text || ''}`, { grp, id: '隅撑（无编号）', tbId: lt?.tbId, tb: null, spec: lt?.spec, specText: lt?.spec?.text || '', mat: '', catFix: '隅撑', len: Lr, st: 'q', inc: !!lt?.spec, nl: 0, nb: 0 });
      r.n += t.both ? 2 : 1; r.nl++; if (t.both) r.nb++; r.pieces.push(t);
      r.remark = `图层「${t.layer}」上没有编号的隅撑示意短线 ${r.nl} 处（其中 ${r.nb} 处跨在梁/柱上，按两侧各一根计），共 ${r.n} 根；${lt?.why || ''}；图上只画示意，长度按 45° 斜撑估：√2×（${wall ? '柱' : '梁'}高 ${h} + 檩条高的一半 ${Math.round(hPur / 2)}）≈ ${Lr} mm`; }
  }
  // 屋面直拉条画在非构件图层（如“附注”）上、檩条平面里写了“L型：L35x1.5mm 双层3道”：按图上和檩条垂直、穿过檩条的长线量，双层 ×2（R.noteTies）
  for (const t of (R.noteTies || [])) { const grp = gname(t.title), sp = parseSpec(t.spec);
    if ([...map.values()].some(r => r.grp === grp && /直拉条/.test(r.id) && r.inc)) continue; // 这张图已经按拉条图层算过直拉条
    const r = add(`NT|${grp}`, { grp, id: '直拉条（说明写法）', tb: null, spec: sp, specText: sp?.text || t.spec, mat: '', catFix: '拉条', len: t.len, n: t.lay, pieces: [], pts: [], st: 'q', inc: !!sp?.wPerM });
    r.remark = `图中写“${t.note}”：拉条没画在构件图层上，按图上和檩条垂直、穿过至少 3 根檩条的长线量（${t.lines} 段、${t.rows} 道，共 ${(t.len / 1000).toFixed(0)} m）${t.lay > 1 ? '，双层按 2 层计' : ''}；规格 ${t.spec}（说明写 L${t.spec.slice(1).split('x')[0]}x${t.spec.split('x')[2]}，按等边角钢）；请核对`; }
  // 屋面隅撑：说明写“图中标有“ ”标志处对应的檩条…设置屋面梁隅撑”，刚架详图里檩条上画了同样的标志（R.roofYC）：
  //   根数 = Σ 各类刚架榀数 × 详图里标志数 × 2（屋面梁两侧）× 说明写的轴号范围占比；长度按 45° 斜撑估，推算项列进红框
  { const Y = R.roofYC; if (Y && Y.n > 0) {
    const rows0 = [...map.values()].filter(r => r.spec?.dims && r.st !== 'x' && r.st !== 'dup' && (r.n || 0) > 0 && r.len);
    const wMed = list => { const a = list.map(r => [r.spec.dims.h || 0, (r.n || 1) * r.len]).filter(x => x[0] >= 150).sort((x, y) => x[0] - y[0]); const tot = a.reduce((q, x) => q + x[1], 0); let acc = 0; for (const x of a) { acc += x[1]; if (acc >= tot / 2) return x[0]; } return 0; };
    const raf = rows0.filter(r => /^(H|H2)$/.test(r.spec.kind) && !isColId(r.id) && !/柱/.test(r.catFix || '') && (r.frame || /刚架|钢架|屋面梁/.test((r.catFix || '') + r.grp)));
    const hB = wMed(raf) || 600, hP = wMed(rows0.filter(r => /^(C|Z)$/.test(r.spec.kind))) || 200, Lr = Math.round(Math.SQRT2 * (hB + hP / 2) / 10) * 10;
    const lt = Y.spec || layerType('隅撑', R)?.spec || null;
    const det = Y.rows.filter(r => r.n > 0).map(r => `${r.id} ${r.n} 榀×${r.m} 处${r.base ? `（本图只画一部分、其余见 ${r.base}，按 ${r.base} 的标志数；只按本图是 ${r.own} 处）` : r.ref ? '（详图里没画标志，按其他刚架中位数）' : ''}`).join('、');
    const r = add('ROOFYC', { grp: '屋面隅撑（按说明和刚架详图标志推算，待确定）', id: '屋面隅撑', tb: null, spec: lt, specText: lt?.text || '', mat: '', len: Lr, n: Y.n, pieces: [], pts: [], st: 'q', inc: !!lt, catFix: '隅撑', tbd: true, tbdUnit: '根', tbdOff: '',
      remark: `图中说明“${Y.note.slice(0, 50)}”：刚架详图里檩条上画了同样的标志（长 ${Y.glyph} mm 的小线）。每处屋面梁两侧各一根：${det}，` + (Y.k < 1 ? `说明只在 ${Y.nAx} 个轴上设（共 ${Y.nF} 榀），按比例 ${Y.k} 折算，` : '') + `共 ${Y.n} 根${Y.nLow < Y.n ? `（只画一部分的刚架按参照榀算，可能偏多；只按各图自己画的标志是 ${Y.nLow} 根，实际在两者之间）` : ''}；规格${Y.spec ? '取' + Y.specWhy : (lt ? '按图层图例' : '图上没找到')}；长度按 45° 斜撑估：√2×（屋面梁高 ${hB} + 檩条高的一半 ${Math.round(hP / 2)}）≈ ${Lr} mm，请按深化图核对` }); r.n = Y.n; } }
  // 钢板天沟（构件表里写“详大样/详建筑图”，没有截面）：长度按平面上天沟编号旁的檐口线量，板厚取天沟大样，展开宽度用参数，列为推算待确认
  { const P0 = rules(); for (const g of (R.gutters || [])) { const grp = gname(g.title), t = g.t || P0.gut[0], w = P0.gut[1], sp = parseSpec(`-${t}X${w}`);
      const r = add(`G|${grp}|${g.id}|天沟`, { grp, id: g.id, tb: null, spec: sp, specText: sp?.text || '', mat: '', catFix: '天沟', len: 0, st: 'q', inc: !!sp, nr: 0, nl: 0, full: 0 });
      r.n = 1; r.len += g.len; r.nr++; r.nl += g.labels; if (g.full) r.full++;
      r.remark = `构件表“${g.id} ${g.name}${g.specText ? ' ' + g.specText : ''}”没写截面；长度按平面上「${g.id}」标注旁的檐口线量：${r.nr} 条共 ${(r.len / 1000).toFixed(1)} m（${r.full ? '写“通长”的取整条线' : ''}${r.full && r.nr > r.full ? '，' : ''}${r.nr > r.full ? `逐跨标的按所标线段，共标 ${r.nl} 处` : ''}）；板厚 ${t} mm（${g.t ? g.tWhy : '图上没读到，按参数'}）；展开宽度图上没有可靠尺寸，暂按参数假设 ${w} mm（不是图纸数据），请按天沟大样/建筑图填实际展开宽度后再确认`; } }
  S.rows = [...map.values()].filter(r => !(r.frame && r.n <= 0)); // 刚架柱整根改归 T型柱/十字柱后，原行数量减到 0 的不再列出
  // 出结果前的自动修正留痕：先记下每行刚从图上读出来时的状态，后面各条规则（去重、按标高/同类推长度、乘处数、改归类……）改过的，
  //   最后逐行比一遍，写进 Excel“自动修正明细”页（原值、新值、依据）
  const snap0 = new Map(S.rows.map(r => [r, { st: r.st, inc: r.inc, n: r.n, len: r.len, spec: r.specText, cat: r.cat }]));
  // 墙面板铺向原则：横铺板/横铺夹芯板 每跨 1 道拉条 + 竖向墙面次檩；竖铺板/竖铺夹芯板 每跨 2 道拉条。这是图上没画时的推算口径，不是图上读出的设计数量。
  //   铺向：参数里选了横铺/竖铺就按参数；否则按图上（含一起上传的建筑图）写的，写了轴号的只管那面墙。
  //   图上画了拉条的墙按图计，每跨道数和原则不一致时只在自检里提示；只画了少数几跨的不自动补，提示核对；
  //   整面墙一根拉条都没画的，按原则逐跨补（长度=这一跨最低到最高一排墙梁）；横铺时没画竖向次檩的跨也补（每跨根数默认和这一跨的拉条道数一样）。都是推算项（核对后勾选才计入）
  { const sel = $('wpDir')?.value || 'auto', det = R.wallPanel || {}, byParam = sel === 'h' || sel === 'v';
    const W0 = S.wall = { dir: byParam ? sel : (det.dir || null), how: byParam ? '参数里选的' : det.dir ? `图中写有“${det.text.slice(0, 30)}”${det.src ? '（' + det.src + '）' : ''}` : '', both: !byParam && !!det.both, det, byParam, views: [], conflict: [], partial: [], add: [], noDir: [], vgNoSpec: [] };
    // 竖向次檩每跨根数：默认和这一跨的拉条道数一样（图上画了几道按几道，没画的按原则补的道数）；参数里填了数字就按参数
    const nvSet = (() => { const v = ($('wpN')?.value ?? '').toString().trim(); return v === '' || isNaN(+v) ? null : Math.max(0, Math.round(+v)); })();
    // 竖向次檩规格：参数 → 图上构件表里的“竖向次檩/竖檩/墙面次檩” → 没有就不套墙梁规格，列为待确认（没有重量）
    const vTbl = [...R.specMap.values()].flat().find(e => e.spec && /竖向次檩|竖檩|竖向檩|墙面次檩|竖向墙梁/.test(e.name || ''));
    // Π 型折件规格（图上一般不画）：参数里填，空着就没有重量、在提醒里列出
    const p50 = piSpec($('pi50')?.value), p100 = piSpec($('pi100')?.value);
    const axOf = t => ((t || '').match(/^([A-Z](?:\/[A-Z])?|\d{1,3}(?:\/\d{1,3})?)\s*轴/) || [])[1];
    for (const v of (R.wallViews || [])) { if (!v.bays || !v.bays.length) continue; const grp = gname(v.title);
      const ax = axOf(v.title.text), byAx = !byParam && ax && det.byAxis?.[ax];
      const dir = byAx ? byAx.dir : W0.dir, how = byAx ? `图中写有“${byAx.text.slice(0, 30)}”${byAx.src ? '（' + byAx.src + '）' : ''}` : W0.how;
      const k = dir === 'h' ? 1 : dir === 'v' ? 2 : 0, dirT = dir === 'h' ? '横铺板' : '竖铺板';
      const bays = v.bays, drawn = bays.filter(b => b.ties > 0), hist = {}; for (const b of drawn) hist[b.ties] = (hist[b.ties] || 0) + 1;
      const mode = drawn.length ? +Object.entries(hist).sort((a, b) => b[1] - a[1])[0][0] : 0;
      W0.views.push({ grp, bays: bays.length, drawn: drawn.length, mode, hist, dir });
      if (drawn.length) {
        if (k && drawn.some(b => b.ties !== k)) W0.conflict.push({ grp, hist, k, dirT });
        if (drawn.length < 0.5 * bays.length) W0.partial.push({ grp, drawn: drawn.length, bays: bays.length }); }
      else if (!k) W0.noDir.push({ grp, bays: bays.length });
      // 整面墙没画拉条：按原则每跨补 k 道
      if (!drawn.length && k) { const lt = layerType('拉条', R, '直', v.sheet); const bySpan = new Map();
        for (const b of bays) bySpan.set(b.span, (bySpan.get(b.span) || 0) + 1);
        for (const [span, nb] of bySpan) { if (span < 300) continue;
          S.rows.push({ key: `WALL|${grp}|tie|${span}`, grp, id: '墙面拉条（按铺向推算）', tbId: lt?.tbId, tb: null, spec: lt?.spec, specText: lt?.spec?.text || '', mat: '', catFix: '拉条', len: span, n: nb * k,
            pieces: [{ sheet: v.sheet, title: v.title }], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: !!lt?.spec, wallRule: true,
            remark: `这面墙图上没画拉条，按${dirT}原则推算（每跨 ${k} 道，${how}），不是图上读出的数量：${nb} 跨 × ${k} 道，每道长取这一跨最低到最高一排墙梁 ${span} mm；${lt?.why || ''}；墙顶斜拉条、撑杆没有计入，请按墙檩详图核对` }); }
        W0.add.push({ grp, what: `拉条 ${bays.length * k} 道`, dirT, how }); }
      // 横铺板：竖向墙面次檩按 Π 型折件补（只补图上这一跨没画竖向次檩的；图上画了的按图，不重复）：
      //   跨中 Π50，每跨根数 = 这一跨的拉条道数（图上画了几道按几道；整面墙没画拉条的按原则 1 道）；
      //   柱子位置另加 Π100，每个柱位一根（这面墙两端的柱也算），长度取相邻跨最低到最高一排墙梁。
      //   图上构件表里有竖向次檩规格的，跨中按图上规格、柱位不另加
      if (dir === 'h') { const need = bays.map(b => ({ b, n: nvSet ?? (b.ties > 0 ? b.ties : k) })).filter(o => !o.b.vg && o.n > 0); if (!need.length) continue;
        const midSp = vTbl?.spec || p50, midNm = vTbl ? '竖向墙面次檩' : '竖向次檩 Π50';
        const grpBy = new Map(); for (const o of need) { const key = o.b.span + '|' + o.n; const g = grpBy.get(key) || grpBy.set(key, { span: o.b.span, per: o.n, nb: 0 }).get(key); g.nb++; }
        for (const g of grpBy.values()) { if (g.span < 300) continue;
          S.rows.push({ key: `WALL|${grp}|vg|${g.span}|${g.per}`, grp, id: `${midNm}（按铺向推算）`, tb: null, spec: midSp, specText: midSp?.text || '', mat: '', catFix: '竖向次檩', len: g.span, n: g.nb * g.per,
            pieces: [{ sheet: v.sheet, title: v.title }], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: !!midSp, wallRule: true,
            remark: `墙面板横铺（${how}）：板横着铺要竖向次檩托板，这面墙有 ${g.nb} 跨图上没画竖向次檩，跨中按每跨 ${g.per} 根推算（${nvSet != null ? '根数按参数' : '和这一跨的拉条道数一样'}），长度取这一跨最低到最高一排墙梁 ${g.span} mm；${vTbl ? `规格取图上构件表“${vTbl.name}”` : midSp ? `Π50 规格按参数“${$('pi50')?.value || ''}”（图上没有，请核对）` : 'Π50 规格没填，暂无重量'}` }); }
        let nCol = 0, Lcol = 0;
        if (!vTbl) { // 柱位 Π100：和需要补的跨相邻的每个柱位一根
          const cols = new Map(); for (const o of need) for (const x of [o.b.x0, o.b.x1]) { const kk = Math.round(x / 100); cols.set(kk, Math.max(cols.get(kk) || 0, o.b.span)); }
          const bySpan = new Map(); for (const sp0 of cols.values()) bySpan.set(sp0, (bySpan.get(sp0) || 0) + 1);
          for (const [span, nc] of bySpan) { if (span < 300) continue; nCol += nc; Lcol += nc * span;
            S.rows.push({ key: `WALL|${grp}|p100|${span}`, grp, id: '竖向次檩 Π100（柱位，按铺向推算）', tb: null, spec: p100, specText: p100?.text || '', mat: '', catFix: '竖向次檩', len: span, n: nc,
              pieces: [{ sheet: v.sheet, title: v.title }], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: !!p100, wallRule: true,
              remark: `墙面板横铺（${how}）：柱子位置另加 Π100 竖向次檩，每个柱位一根（这面墙 ${nc} 个柱位，含两端），长度取相邻跨最低到最高一排墙梁 ${span} mm；${p100 ? `规格按参数“${$('pi100')?.value || ''}”（图上没有，请核对）` : 'Π100 规格没填，暂无重量'}` }); } }
        W0.add.push({ grp, what: `${vTbl ? '竖向次檩' : '跨中 Π50'} ${need.reduce((a, o) => a + o.n, 0)} 根${!vTbl ? `、柱位 Π100 ${nCol} 根` : ''}${midSp && (vTbl || p100) ? '' : '（没有规格，暂无重量）'}`, dirT, how });
        if (!midSp || (!vTbl && !p100)) W0.vgNoSpec.push(grp); } } }
  // 图中注明“屋面/墙面/雨棚檩条设双层拉条”（与拉条同一张图）：有编号的拉条也按上下两层计（根数×2）；
  // 注明里写了屋面/墙面/雨棚的只管那一类视图；规格里已写“双层”或“2Φ”的不再翻倍
  // 图中注明“屋面/墙面檩条设双层拉条”：平面上一根线代表上下两道 → 根数×2。
  //   说明写在本图纸上；或写在没有拉条的说明页上、且写明了管哪一类（屋面/墙面/雨篷）。规格已写“双层/2Φ”的不再翻倍；
  //   图上已经把两层画成两根紧挨着的平行线的（一半以上的线都有这样的“伴线”），也不再翻倍，只提示
  { const RD = R.rodDouble || [], vt = s => /雨棚|雨篷/.test(s) ? 'canopy' : /屋面/.test(s) ? 'roof' : /墙/.test(s) ? 'wall' : '';
    const rodRow = r => { const nm = (r.catFix || '') + (r.tb?.name || '') + r.id; return /拉条/.test(nm) && !/撑杆|套管/.test(nm); };
    const pcSheet = r => (r.pieces || []).find(p => p.sheet !== undefined && p.sheet >= 0)?.sheet;
    const tieSheets = new Set(S.rows.filter(r => rodRow(r) && r.n > 0).map(pcSheet).filter(s => s !== undefined));
    const segOf = p => p.p0 && p.p1 ? [p.p0, p.p1] : null;
    const twin = (p, pool) => { const s = segOf(p); if (!s) return false; const [a, b] = s, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 300) return false; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      return pool.some(q => { if (q === p) return false; const t = segOf(q); if (!t) return false; const [c, d] = t, M = Math.hypot(d[0] - c[0], d[1] - c[1]); if (M < 300) return false;
        if (Math.abs(((d[0] - c[0]) * uy - (d[1] - c[1]) * ux) / M) > 0.02) return false; const off = Math.abs((c[0] - a[0]) * uy - (c[1] - a[1]) * ux); if (off < 20 || off > 400) return false;
        const t0 = (c[0] - a[0]) * ux + (c[1] - a[1]) * uy, t1 = (d[0] - a[0]) * ux + (d[1] - a[1]) * uy; return Math.min(L, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) > 0.5 * Math.min(L, M); }); };
    if (RD.length) for (const r of S.rows) {
      if (r.dbl || !(r.n > 0) || !rodRow(r) || (r.spec?.mult || 1) >= 2 || /双层|^\s*2\s*[ΦφФфL]|2\s*根/i.test(r.spec?.text || '')) continue;
      const sh = pcSheet(r); if (sh === undefined) continue;
      // 说明里没写屋面/墙面时，按这句话所在视图的图名定范围（屋面檩条分区表里的“双层3道”只管屋面视图）
      const ds = d0 => vt(d0.text) || vt(d0.title || '');
      const rt = vt(r.grp || ''); const d = RD.find(d => d.sheet === sh && (!ds(d) || !rt || ds(d) === rt)) || (rt && RD.find(d => !tieSheets.has(d.sheet) && ds(d) === rt)); if (!d) continue;
      const note = d.text.replace(/^[^一-龥A-Za-z0-9]+/, '').slice(0, 24);
      const pool = S.rows.filter(q => rodRow(q) && pcSheet(q) === sh && q.grp === r.grp).flatMap(q => q.pieces || []), ps = (r.pieces || []).filter(segOf);
      if (ps.length && ps.filter(p => twin(p, pool)).length > 0.5 * ps.length) { r.remark = (r.remark ? r.remark + '；' : '') + `图中注明“${note}”，图上已画成两根紧挨的平行线，按图上根数计，不再×2，请核对`; continue; }
      r.n *= 2; r.dbl = true; r.remark = (r.remark ? r.remark + '；' : '') + `图中注明“${note}”${d.sheet !== sh ? '（说明页）' : ''}，按上下两层计（根数×2）`; } }
  // 图上写明内板上置且给了次檩规格：每根屋面主檩上一道次檩，按主檩总长推算（待确认）
  { const rb = S.R.roofBuild || {}; const sp2 = rb.spec || spec2nd($('sp2')?.value || ''); if ($('sp2on')?.value === '1' && rb.mode !== 'down' && sp2) { const roofP = S.rows.filter(r => /屋面檩|WL/i.test((r.tb?.name || '') + r.id) && r.len);
      const L = roofP.reduce((a, r) => a + r.n * r.len, 0); if (L > 0) S.rows.push({ key: 'roof2nd', grp: '屋面次檩（按屋面做法推算）', id: '次檩', tb: null, spec: sp2, specText: sp2.text, mat: '', len: Math.round(L), n: 1, pieces: [], pts: [], st: 'ok', inc: true, catFix: '屋面次檩', remark: `已在参数中确认屋面内板上置；${rb.src ? '「' + rb.src + '」' : '图'}中屋面做法写有“${rb.text.slice(0, 30)}”：内板（钢承板）铺在主檩上、外板靠次檩托起，每根屋面主檩上一道次檩，长度取主檩总长；${rb.spec ? '规格按图' : '规格按参数：' + sp2.text}` }); } }
  // 图集吊车梁（图上只写 GDL9-20 这类图集编号、没写截面，按跨度和起重量估的截面）：标“待确定”，列进最上方红框；
  //   只按标得最多的那张图（吊车梁布置图）计，别的图（剖面、平台图）里碰到的同编号是引用，不重复计
  //   截面取自吊车梁详图（编号旁写的截面）时也一样只按布置图计，但不算“待确定”
  { const estOf = r => (S.R.specMap?.get(r.id) || []).find(a => a.crane);
    const er = S.rows.filter(r => r.inc && r.n > 0 && estOf(r));
    if (er.length) { const byG = new Map(); for (const r of er) byG.set(r.grp, (byG.get(r.grp) || 0) + r.n * (r.len || 0));
      const g0 = [...byG].sort((a, b) => b[1] - a[1])[0][0];
      for (const r of er) { const a = estOf(r);
        if (r.grp !== g0) { r.inc = false; r.st = 'dup'; r.remark = `图集吊车梁 ${r.id} 按「${g0}」计，这张图里是引用，不重复计`; continue; }
        if (a.est) { r.tbd = true; r.tbdUnit = '根'; r.remark = (r.remark ? r.remark + '；' : '') + a.spec.est; } else if (!(r.remark || '').includes(a.remark)) r.remark = (r.remark ? r.remark + '；' : '') + a.remark; } } }
  // 吊车附属件（图上一般不画，只要有吊车梁就要考虑）：按吊车梁布置图里画的线推算，标“待确定”，计入总重，结果最上方单独醒目列出
  S.craneAcc = null;
  { const tl = S.R.textList || [], isCr = r => r.inc && r.spec && r.n > 0 && r.len > 0 && (/^(GDL|DCL|DL)-?\d/i.test(r.id) || /吊车梁/.test(((S.R.specMap?.get(r.id) || [])[0]?.name || '') + (r.tb?.name || '')));
    const cr = S.rows.filter(isCr);
    if (cr.length) {
      const byG = new Map(); for (const r of cr) byG.set(r.grp, (byG.get(r.grp) || 0) + r.n * r.len);
      const g0 = [...byG].sort((a, b) => b[1] - a[1])[0][0], main = cr.filter(r => r.grp === g0);
      // 轨道线：同走向、垂直坐标相同（±0.5m）的吊车梁连成一条
      const ln = new Map();
      for (const r of main) for (const p of r.pieces || []) { const u = p.run?.u || [1, 0], h = Math.abs(u[0]) >= Math.abs(u[1]), q = p.p0 || p.run?.segs?.[0]?.a; if (!q) continue;
        const c = h ? q[1] : q[0], k = (h ? 'H' : 'V') + Math.round(c / 500); const o = ln.get(k) || { h, c, L: 0, lo: Infinity, hi: -Infinity }; o.L += p.len || r.len;
        if (isFinite(p.a) && isFinite(p.b)) { o.lo = Math.min(o.lo, p.a, p.b); o.hi = Math.max(o.hi, p.a, p.b); (o.iv = o.iv || []).push([Math.min(p.a, p.b), Math.max(p.a, p.b)]); } ln.set(k, o); }
      // 同一条线上的吊车梁位置有几十毫米的出入：按 ±0.6 m 聚成一条；零星几根（不到最长一条的 30%）是别处标的引用，不算一条轨道线
      const lnC = []; for (const o of [...ln.values()].sort((a, b) => (a.h - b.h) || (a.c - b.c))) { const g = lnC[lnC.length - 1]; if (g && g.h === o.h && Math.abs(o.c - g.c) <= 600) { g.L += o.L; g.lo = Math.min(g.lo, o.lo); g.hi = Math.max(g.hi, o.hi); g.iv = (g.iv || []).concat(o.iv || []); } else lnC.push(Object.assign({}, o, { iv: (o.iv || []).slice() })); }
      // 轨道线长度：取这条线上吊车梁首尾的范围（个别跨的吊车梁没量到长度时，按根数相加会偏短）
      for (const o of lnC) if (isFinite(o.lo) && isFinite(o.hi) && o.hi - o.lo > o.L && o.hi - o.lo < 1.3 * o.L) o.L = o.hi - o.lo;
      const Lmx = Math.max(0, ...lnC.map(o => o.L)), rails = lnC.filter(o => o.L > Math.max(3000, 0.3 * Lmx));
      // 走道板线：相距 ≤3m、纵向范围重合 ≥80% 的两条轨道线（同一柱线两侧）共用一条走道板；长度取两条轨道线重合的那一段（一条只到伸缩缝、另一条通长时，按短的那段）
      const ovl = (a, b) => !isFinite(a.lo) || !isFinite(b.lo) ? true : (Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo)) >= 0.8 * Math.min(a.hi - a.lo, b.hi - b.lo);
      const walks = []; for (const o of rails) { const w = walks[walks.length - 1]; if (w && w.h === o.h && Math.abs(o.c - w.c1) <= 3000 && w.n < 2 && ovl(w.last, o)) { w.n++; w.c1 = o.c; w.L = isFinite(o.lo) && isFinite(w.last.lo) ? Math.min(o.hi, w.last.hi) - Math.max(o.lo, w.last.lo) : Math.max(w.L, o.L); } else walks.push({ h: o.h, c0: o.c, c1: o.c, n: 1, L: o.L, last: o }); }
      const Lrail = rails.reduce((a, o) => a + o.L, 0) || main.reduce((a, r) => a + r.n * r.len, 0);
      // 只认图名、构件名这类明确写法；说明里“……制动桁架、走道板等”这种列举不算
      const trussRe = /制动桁架/, enumer = t => /走道板|等\)|等）|[、，,].*[、，,]/.test(t);
      let truss = tl.find(t => trussRe.test(t) && !enumer(t) && t.length <= 30) || [...(S.R.specMap || [])].map(([k, v]) => v[0]?.name || '').find(n => trussRe.test(n)), brkPl = tl.find(t => /制动板/.test(t) && !enumer(t) && t.length <= 30);
      // 吊车梁布置图里每跨都有、没写规格的附属件（CL-9、AL-9 这类）：图集吊车梁的制动构件（制动板/制动桁架），按每跨一件、长同编号里的跨度，
      //   按 8 mm 花纹板宽 0.8 m + 边梁槽钢 [16 约 67 kg/m 估；有了制动构件就不再另估走道板（制动板兼作走道），栏杆照估
      const aux = (S.R.craneAux || []);
      const rail = tl.find(t => /轨道(型号|规格)?[为:：]?\s*(QU\s*\d+|P\s*\d+|\d+\s*kg\/m|[-—]+\s*kg\/m)/i.test(t)), stop = tl.find(t => /车挡/.test(t));
      const railKg = rail && /(\d+(?:\.\d+)?)\s*kg\/m/i.exec(rail), railQU = rail && /QU\s*(\d+)/i.exec(rail);
      const QU = { 70: 52.8, 80: 63.69, 100: 88.96, 120: 118.1 }, rkg = railKg ? +railKg[1] : railQU && QU[railQU[1]] ? QU[railQU[1]] : 0;
      const segOf = o => { const iv = (o.iv || []).slice().sort((a, b) => a[0] - b[0]); const gs = []; let end = iv.length ? iv[0][1] : 0; for (const x of iv.slice(1)) { gs.push(x[0] - end); end = Math.max(end, x[1]); }
        const g0 = gs.length ? gs.slice().sort((a, b) => a - b)[Math.floor(gs.length / 2)] : 0; return 1 + gs.filter(g => g >= 300 && g >= g0 + 300 && g <= 3000).length; }, nSeg = rails.reduce((a, o) => a + segOf(o), 0), nJoint = nSeg - rails.length;
      // 车挡：每条轨道线两头各 1 个；同一条轨道线上吊车梁在伸缩缝处断开（相邻两跨之间的空比这条线上平常的缝大 300 mm 以上、且不超过 3 m——
      //   每跨都画一道缝的图按平常的缝算，空了一整跨以上的是那跨没量到，不当伸缩缝），断开处两边的车挡单列待确认
      const nStop = (rails.length || 1) * 2, single = walks.filter(w => w.n === 1), dbl = walks.filter(w => w.n === 2);
      const C = { _rails: rails, lines: rails.length, Lrail, walks: walks.length, truss, brkPl, rail, rkg, stop, nStop, rows: [], aux: [] };
      // 图上既没画走道板（吊车梁节点详图里没有），全套图文字里也没出现“走道/检修道”：走道板和走道板栏杆列出来但不计入（勾上才计入）
      const noWalk = !S.R.craneWalk && !tl.some(t => /走道|检修道|检修平台/.test(t)), NOWALK = '图上没画、也没写走道板，不计入；实际有的话请勾上';
      const est = (key, id, text, wPerM, len, n, cat, why, off, ex) => { if (noWalk && /^(walk|rail2|wang|wedge)/.test(key)) { off = off || NOWALK; why = why + '。' + NOWALK; } const sp = { kind: 'SUM', dims: { parts: [] }, text, A: 0, wPerM, sPerM: 0, ...(ex || {}) };
        const r = { key: 'CRANE|' + key, grp: '吊车附属件（图上没画，按规则估，待确定）', id, tb: null, spec: sp, specText: text, mat: 'Q235B', len: Math.round(len), n, pieces: [], pts: [], st: 'q', inc: !off, catFix: cat, sumFix: cat, tbd: true, tbdOff: off || '', remark: why };
        S.rows.push(r); C.rows.push(r); };
      // 吊车牛腿：详图（“吊车梁,牛腿,柱连接节点图”）里读到牛腿截面、长度和加劲板（R.craneBracket），个数 = 每条轨道线上吊车梁的支座数（吊车梁根数 + 段数）
      { const B = S.R.craneBracket; if (B && B.length) { const nB = rails.reduce((a, o) => a + ((o.iv || []).length || Math.round(o.L / 9000)) + segOf(o), 0);
          const L = Math.round(B.reduce((a, b) => a + b.L, 0) / B.length), w = B[0].wPerM, pk = +(B.reduce((a, b) => a + b.plateKg, 0) / B.length).toFixed(1), kgEach = w * L / 1000 + pk;
          if (nB > 0) est('bracket', '吊车牛腿', `${B[0].spec} 牛腿+加劲板`, kgEach / L * 1000, L, nB, '钢柱',
            `「${B.map(b => b.title).join('」「')}」里牛腿截面 ${B[0].spec}、长 ${L} mm（按详图比例 1:${B[0].k} 量），加劲板 ${[...new Set(B.flatMap(b => b.plates))].join('、')}，每个牛腿约 ${fmt(kgEach, 0)} kg（牛腿 ${fmt(w * L / 1000, 0)} + 加劲板 ${fmt(pk, 0)}）；个数 = 吊车梁布置图里每条轨道线上吊车梁的支座数（吊车梁根数 + 段数），${rails.length} 条轨道线共 ${nB} 个。钢柱的连接板比例里不含牛腿，这里单列`); } }
      // 吊车梁布置图里每跨都有、不在构件表里的附属编号（CL-9、AL-9 这类）：图上没说明是什么，不单独估重；
      //   吊车梁节点详图里画了走道板（波纹板/花纹钢板、边梁）时按图算走道板，详图里没画时按规则估走道板
      const CW = S.R.craneWalk, auxTxt = aux.length ? `；吊车梁旁每跨标的 ${aux.map(a => `${a.id}（${a.n} 个）`).join('、')} 图上没说明，按走道板分段编号看待，不另计重量` : '';
      if (!truss || CW) {
        const WK = CW ? CW.plate.kgM2 : CRANE_ACC.walkKgM2, src = CW ? `吊车梁节点详图里画的${CW.plate.why}，约 ${WK} kg/m²` : `${WK} kg/m²（含托架角钢）`;
        // 详图里画了走道板，却只画了两条吊车梁之间的那种（没写“边梁”）：边柱一侧没有走道，单侧走道板不计入（列出来、可勾选）
        const offSingle = !!(CW && !CW.edge && dbl.length);
        for (const [ws, nm] of [[single, '单侧'], [dbl, '中柱两侧共用']]) if (ws.length) {
          const L = ws.reduce((a, w) => a + w.L, 0) / ws.length;
          // 中柱两侧共用的走道板：宽按两条吊车梁线的间距（0.5~2.5 m 以内才用），否则按常用宽度
          const gap = nm === '单侧' ? 0 : ws.map(w => Math.abs(w.c1 - w.c0)).sort((a, b) => a - b)[Math.floor(ws.length / 2)], bf = (() => { const bs = main.map(r => r.spec?.dims?.b).filter(x => x > 0).sort((a, b) => a - b); return bs.length ? bs[Math.floor(bs.length / 2)] : 300; })(), net = gap - bf, wd = nm === '单侧' ? CRANE_ACC.wSingle : (net >= 500 && net <= 2500 ? Math.round(net / 50) * 50 / 1000 : CRANE_ACC.wDouble);
          const wdWhy = nm === '单侧' ? `宽按常用 ${wd} m` : (net >= 500 && net <= 2500 ? `宽按两条吊车梁中心距 ${fmt(gap / 1000, 2)} m 减去一个吊车梁翼缘宽 ${bf} mm（两边各占半个翼缘）≈ ${wd} m` : `宽按常用 ${wd} m`);
          est('walk' + nm, `吊车走道板（${nm}）`, `走道板 宽${wd}m ${WK}kg/m²`, wd * WK, L, ws.length, '吊车走道板',
            (CW ? '图上画了走道板：' : '图上没画走道板：') + `按吊车梁布置图，轨道线 ${rails.length} 条，相距 3m 以内的两条（中柱两侧）共用一条走道板，共 ${walks.length} 条走道板线；这 ${ws.length} 条${nm}，每条长${nm === '单侧' ? '同吊车梁' : '取两条吊车梁重合的一段'} ${fmt(L / 1000, 0)} m，${wdWhy}，板按${src}。请核对宽度` + auxTxt + (offSingle && nm === '单侧' ? '。吊车梁节点详图里只画了两条吊车梁之间的走道（没画边柱一侧的边梁/托架），边柱一侧按没有走道板处理，这行不计入；实际有的话请勾上' : ''), offSingle && nm === '单侧' ? '详图只画了中柱两侧的走道' : '', { plateW: wd });
          if (CW && CW.angle) est('wang' + nm, `走道板收边角钢（${nm}）`, CW.angle.text, CW.angle.wPerM, L, ws.length * 2, WALK_BEAM,
            `吊车梁节点详图里走道板两边有“波纹板收边角钢 ${CW.angle.text}”：每条走道板两边各一道，长同走道板`, offSingle && nm === '单侧' ? '详图只画了中柱两侧的走道' : '', { sPerM: CW.angle.sPerM || 0 });
          if (CW && CW.edge && nm === '单侧') est('wedge', '走道板边梁', CW.edge.text, CW.edge.wPerM, L, ws.length, WALK_BEAM,
            `吊车梁节点详图里边柱一侧走道板外侧画了“边梁 ${CW.edge.text}”：每条单侧走道板一道，长同走道板（中柱两侧的走道板两边都是吊车梁，不设边梁）`, '', { sPerM: CW.edge.sPerM || 0 }); }
        const wk = offSingle ? dbl : walks, nRail = wk.reduce((a, w) => a + (w.n === 2 ? 2 : 1), 0), Lr = wk.reduce((a, w) => a + w.L * (w.n === 2 ? 2 : 1), 0) / Math.max(1, nRail);
        est('rail2', '走道板栏杆', `栏杆 ${CRANE_ACC.railKgM}kg/m`, CRANE_ACC.railKgM, Lr, nRail, '走道板栏杆',
          `有走道板就有栏杆，图上没画。${offSingle ? '只算中柱两侧的走道板（边柱一侧按没有走道），' : '单侧走道板外侧一道、'}中柱两侧共用的走道板两侧各一道，共 ${nRail} 道，长度同走道板（平均 ${fmt(Lr / 1000, 0)} m）、${CRANE_ACC.railKgM} kg/m 估（含立柱、扶手、中横杆），请按深化图核对`);
      }
      est('stop', '车挡', `车挡 约${CRANE_ACC.stopKg}kg/个`, CRANE_ACC.stopKg, 1000, nStop, '车挡',
        `图上没画车挡${stop ? '（图上提到：“' + stop.slice(0, 30) + '”）' : ''}。按每条轨道线两头各 1 个：${rails.length} 条 × 2 = ${nStop} 个，每个约 ${CRANE_ACC.stopKg} kg 估（经验单重，车挡型号写了的请按图集核对单重），请核对`);
      // 伸缩缝处吊车梁断开：一般两边各是一段独立的运行区、各设车挡（合肥46号手算稿和用户确认如此）；也可能轨道连续——单列一行、默认计入，轨道连续的去掉勾
      if (nJoint) est('stopJ', '车挡（伸缩缝断开处）', `车挡 约${CRANE_ACC.stopKg}kg/个`, CRANE_ACC.stopKg, 1000, nJoint * 2, '车挡',
        `吊车梁布置图里同一条轨道线上吊车梁在伸缩缝处断开 ${nJoint} 处（相邻两跨之间空出的缝比平常大），如果断开处两边是各自独立的吊车运行区，每处两边各 1 个车挡，共 ${nJoint * 2} 个；轨道连续、吊车能开过去的就不要。图上看不出是哪种，按常见做法（伸缩缝两边各自设车挡）计入；轨道连续的话请去掉勾`);
      S.craneAcc = C; } }
  // 钢平台花纹钢板（电柜平台、设备平台等平面布置图里写了“-6花纹钢板”，板不编号、不单独画）：按平台平面外轮廓面积推算，列进红框
  for (const P of S.R.platPlate || []) {
    // 这张平台图代表几处平台（轴号圈里并排写了 C、D 两根轴）：图上量到的平台梁、柱也按处数乘
    if (P.mult > 1) for (const r of S.rows) if (r.grp === P.title && r.n > 0 && !r.platMul) { r.n *= P.mult; r.platMul = P.mult; r.remark = (r.remark ? r.remark + '；' : '') + `平台图轴号圈里同时写了 ${P.multAx} 轴，这张图代表 ${P.mult} 处同样的平台，根数×${P.mult}`; }
    if (P.beams) { const B = P.beams, sp = { kind: 'SUM', dims: { parts: [] }, text: `平台梁 约${B.wPerM}kg/m`, A: 0, wPerM: B.wPerM, sPerM: 0 };
      S.rows.push({ key: 'PLATB|' + P.title, grp: `${P.title}（平台梁按平面梁线推算，待确定）`, id: '平台梁（无编号）', tb: null, spec: sp, specText: sp.text, mat: 'Q355B', len: Math.round(B.L / B.n), n: B.n, pieces: [], pts: [], st: 'q', inc: true, catFix: '钢梁', sumFix: '钢梁', tbd: true, tbdUnit: '根', tbdOff: '',
        remark: `「${P.title}」上梁没标编号：长度按平面里梁图层上的 ${B.lines} 道梁线量，共 ${fmt(B.L / 1000, 0)} m、按画的分段 ${B.n} 根；规格按构件表里图上一处都没标到、和本平台对应的梁：${B.ids.join('、')}，分不出每道线是哪种，按平均单重 ${B.wPerM} kg/m 估（可信度：中低，请按平台节点详图核对）` }); }
    const pat = '扁豆形', kg0 = +(40.7 * P.thk / 5).toFixed(2), kg = +(kg0 + (P.rib ? P.rib.kgM2 : 0)).toFixed(2), wd = P.W / 1000;
    const sp = { kind: 'SUM', dims: { parts: [] }, text: `花纹钢板PL${P.thk}（${pat}）宽${fmt(wd, 2)}m${P.rib ? ' + 加劲肋' + P.rib.text : ''}`, A: 0, wPerM: wd * kg, sPerM: 0, plateW: wd };
    S.rows.push({ key: 'PLAT|' + P.title, grp: `${P.title}（平台板按平面轮廓推算，待确定）`, id: '平台花纹钢板', tb: null, spec: sp, specText: sp.text, mat: 'Q235B', len: P.L, n: P.mult || 1, pieces: [], pts: [], st: 'q', inc: true, catFix: '花纹板平台板', sumFix: '花纹板平台板', tbd: true, tbdOff: '',
      remark: `「${P.title}」里平台板不编号：按平面图里平台外边线量，宽 ${fmt(wd, 2)} m、长 ${fmt(P.L / 1000, 1)} m（断开的地方不算），面积约 ${P.area} m²；板厚按图上“${P.note}”，单重按 GB/T 33974 ${pat} ${kg0} kg/m²（图上没写花纹形状按扁豆形）` +
        (P.rib ? `，加图上板下加劲肋“${P.rib.text}”约 ${P.rib.kgM2} kg/m²` : '') + '。外轮廓面积没扣梁顶翼缘占的宽度，栏杆另列一行，请按深化图核对' + (P.mult > 1 ? `；图上轴号圈里同时写了 ${P.multAx} 轴，这张图代表 ${P.mult} 处同样的平台，按 ${P.mult} 处计` : '') });
    // 平台四周的防护栏杆：图上一般不画，按平台外轮廓周长一道估（和吊车走道板栏杆同一个单重）
    { const per = 2 * (P.L + P.W), rk = CRANE_ACC.railKgM, sp2 = { kind: 'SUM', dims: { parts: [] }, text: `栏杆 ${rk}kg/m`, A: 0, wPerM: rk, sPerM: 0 };
      S.rows.push({ key: 'PLATR|' + P.title, grp: `${P.title}（平台板按平面轮廓推算，待确定）`, id: '平台栏杆', tb: null, spec: sp2, specText: sp2.text, mat: 'Q235B', len: Math.round(per), n: P.mult || 1, pieces: [], pts: [], st: 'q', inc: true, catFix: '平台栏杆', sumFix: '平台栏杆', tbd: true, tbdOff: '',
        remark: `「${P.title}」平台四周要有防护栏杆，图上没画：按平台外轮廓周长 2×(${fmt(P.L / 1000, 1)}+${fmt(wd, 2)}) ≈ ${fmt(per / 1000, 1)} m 一道、${rk} kg/m 估（含立柱、扶手、中横杆）；靠墙、接楼梯的边可能不设，请按深化图核对` }); }
  }
  S.xwarn = [];
  // 截面文字和图上画的高度对不上的刚架构件：列入自检
  { const bad = (R.frameParts || []).filter(f => !f.brace && f.len && f.lev !== 2); const seenB = new Set();
    for (const f of bad) { const k = f.frame + '|' + f.text; if (seenB.has(k)) continue; seenB.add(k); S.xwarn.push(`${f.frame}：截面“${f.text}”旁边画的构件高（或宽）约 ${f.depth} mm，和截面尺寸对不上，已按截面文字计入，请核对图纸`); } }
  // 同一根柱：楼层平面里又标了一次（柱从柱平面图的柱底一直往上），只作引用，不重复计
  // 平面图里另标编号的外挑梁（如雨蓬梁 YPL1）就是刚架立面里柱外侧的那批梁：已按刚架立面计，编号这边不重复计
  for (const r of S.rows) { const u = R.frameDupIds?.[r.id]; if (!u || u.unsure || r.frame || !(r.inc || (u.noLine && r.st === 'x'))) continue;
    if (u.noLine) { r.inc = false; r.st = 'dup'; r.remark = `平面图里 ${r.id} 共 ${u.n} 处，只写了编号、没画能量长度的线；截面 ${u.spec} 和个数跟刚架立面（${u.frames}，共 ${u.nOut} 榀）柱外侧的外挑梁对得上：已按刚架立面计，这里不重复计`; continue; }
    r.inc = false; r.st = 'dup'; r.remark = `平面图里 ${r.id} 共 ${u.n} 处，和刚架立面（${u.frames}，共 ${u.nOut} 榀）柱外侧的外挑梁是同一批（截面 ${u.spec} 一样、个数一样、长度一样、都在刚架轴线上）：已按刚架立面计（立面写得更细），这里不重复计`; }
  for (const r of S.rows) if (r.flPlan && isColId(r.id) && r.inc && S.rows.some(c => c !== r && c.colPlan && c.inc && c.id === r.id && c.bldg === r.bldg && c.len >= (r.len || 0))) { r.inc = false; r.st = 'dup'; r.remark = '同一根柱在柱平面图里已从柱底算起，楼层平面上的编号只是引用'; }
  // 有门式刚架详图的楼栋：柱平面图里截面高、翼缘宽和刚架柱一样的柱，就是刚架柱，已按刚架详图分段计入
  { const fr = (R.frameParts || []).filter(f => f.vert && f.len);
    // 构件表里写成“十字 H600x350x16x20+H500x300x16x20”的十字柱：按主 H（第一段）和刚架柱比；刚架立面里另加的 H 已按“十字柱加H”计入
    const mainH = sp => sp?.kind === 'H' ? sp : sp?.kind === 'SUM' && sp.dims.parts?.[0]?.kind === 'H' && sp.dims.parts.every(q => q.kind === 'H') ? sp.dims.parts[0] : null;
    for (const r of S.rows) { const rH = mainH(r.spec); if (!r.colPlan || !r.inc || !rH) continue;
      const same = fr.filter(f => (f.title?.bldg || '') === r.bldg && f.spec.kind === 'H' && Math.abs(f.spec.dims.h - rH.dims.h) < 1 && Math.abs(f.spec.dims.b - rH.dims.b) < 1);
      if (!same.length) continue;
      // 位置也要对上：柱编号落在“有刚架的数字轴线”上才是刚架柱；落在没有刚架的轴线、分轴上的是另外的柱（如端部办公区外侧那排），照算
      const NA = S.R.colNumAx || {}, loc = (r.pts || []).map(p => NA[p[0] + ',' + p[1]]), off = loc.filter(o => o && !o.onFrame);
      if (S.R.frameAxes && off.length) { const offAx = [...new Set(off.map(o => o.ax))].join('、');
        if (off.length >= r.n) { r.remark = (r.remark ? r.remark + '；' : '') + `截面和刚架柱一样，但都在 ${offAx} 轴上，这几根轴线上没有刚架，是另外的柱，照算`; continue; }
        const keep = off.length, dupN = r.n - keep;
        S.rows.push(Object.assign({}, r, { key: r.key + '|frameDup', n: dupN, pts: [], inc: false, st: 'dup', remark: `与刚架详图里的柱（${[...new Set(same.map(f => f.text))].join('、')}）是同一批柱（在有刚架的轴线上），已按刚架详图计入` }));
        r.n = keep; r.remark = (r.remark ? r.remark + '；' : '') + `本图共 ${keep + dupN} 根，其中 ${dupN} 根在有刚架的轴线上、已按刚架详图计入；这 ${keep} 根在 ${offAx} 轴上（没有刚架），照算`; continue; }
      r.inc = false; r.st = 'dup'; r.remark = `与刚架详图里的柱（${[...new Set(same.map(f => f.text))].join('、')}）是同一批柱，已按刚架详图计入`;
      const diff = same.filter(f => Math.abs(f.spec.wPerM - rH.wPerM) / rH.wPerM > 0.03);
      if (diff.length) S.xwarn.push(`${r.id}：构件表截面 ${r.specText}，刚架详图写 ${[...new Set(diff.map(f => f.text))].join('、')}，两处不一致，现按刚架详图计，请核对`); } }
  // 柱平面图上的柱，长度是按标高推出来的；同一编号在立面/墙面布置图里画出了整根柱（实际长度）时，按立面图的长度计，
  // 柱平面里的根数扣掉立面里已画出的根数，剩下立面里看不到的才按推算长度计
  { const bOf = r => r.bldg || (r.grp.match(/（([^）]+)）$/) || [])[1] || '';
    const elev = S.rows.filter(r => r.inc && !r.colPlan && !r.flPlan && r.len && isColId(r.id) && /立面|墙檩|墙面|山墙/.test(r.grp) && !/详图|大样/.test(r.grp));
    const plan = S.rows.filter(r => r.colPlan && r.inc && r.st === 'q');
    const keys = new Set(plan.map(r => bOf(r) + '|' + r.id));
    for (const k of keys) { const [b, id] = k.split('|'); const es = elev.filter(r => r.id === id && bOf(r) === b); if (!es.length) continue;
      const mx = Math.max(...es.map(r => r.len)); let eN = es.filter(r => r.len >= 0.5 * mx).reduce((s, r) => s + r.n, 0);
      for (const r of plan.filter(r => r.id === id && bOf(r) === b).sort((p, q) => q.n - p.n)) { if (eN <= 0) break; const d = Math.min(eN, r.n); eN -= d; r.n -= d;
        if (r.n <= 0) { r.n = d; r.inc = false; r.st = 'dup'; r.remark = `立面/墙面布置图里画出了这 ${d} 根 ${id} 的整根长度，已按立面图计入`; }
        else r.remark = (r.remark ? r.remark + '；' : '') + `其中 ${d} 根在立面/墙面布置图里已按实际长度计入，这里只计其余 ${r.n} 根`; } } }
  // 楼梯、平台平面上只标了柱编号、按标高推不出长度的柱（“图上没找到构件线”）：同一编号在剖面/立面里画出了柱身、量到了长度时，
  //   柱长取剖面里量的（最常见的那个）；根数按平面数：同一部楼梯/平台（图名去掉“一层/二~四层平面图”后相同，如 LT3、室外钢梯）各层平面标的是同一批柱，
  //   按标得最多的那一层算；剖面里已画出、已计入的根数扣掉，剩下的列为推算（核对后勾选才计入）；不剩的，平面上的编号只是引用
  { const floorKey = g => { const m = /^(.*?)\s*(?:[一二三四五六七八九十\d]+(?:\s*[~～、,，-]\s*[一二三四五六七八九十\d]+)*|地下|地上|中间|标准|首|底|顶|屋顶|夹|休息平台)层\s*(?:结构)?(?:平面)?(?:布置)?图?(.*)$/.exec(g); return m && m[1].trim() ? m[1].trim() + '|' + m[2].trim() : ''; }; // 图名去掉楼层：“LT3 二层平面图”→LT3；同一张图的“一/二”分图仍分开；只写楼层的通用平面图不合并
    const xs = S.rows.filter(r => r.st === 'x' && isColId(r.id) && /平面|布置/.test(r.grp) && !/立面|剖面|柱脚|地脚螺栓|预埋螺栓/.test(r.grp) && r.n > 0);
    const secs = S.rows.filter(r => r.inc && r.len > 0 && isColId(r.id) && (r.st === 'ok' || r.st === 'q') && /剖面|立面/.test(r.grp) && !r.colPlan && !r.flPlan);
    for (const id of new Set(xs.map(r => r.id))) { const es = secs.filter(e => e.id === id); if (!es.length) continue;
      const cnt = new Map(); for (const e of es) cnt.set(e.len, (cnt.get(e.len) || 0) + e.n); const L = [...cnt].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
      const Ns0 = es.reduce((a, e) => a + e.n, 0), rs = xs.filter(r => r.id === id);
      // 剖面里只画了柱的一小段（< 3 m，长短不一）：多半是剖切到的一截，不是整根柱。同一区域（图名前缀相同，如“办公部分…”）
      //   截面高相近（±20%）、按标高算出整根长度的柱，长度是它的 2 倍以上时，按那些柱长度的中位数估（推算，可信度中）
      let Lref = null; { const cp = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }, g0 = rs[0].grp;
        const refs = L < 3000 ? S.rows.filter(c => c.inc && c.id !== id && isColId(c.id) && c.len >= 2 * L && c.len <= 30000 && cp(c.grp, g0) >= 3 && Math.abs((c.spec?.dims?.h || 0) - (rs[0].spec?.dims?.h || 0)) <= 0.2 * (rs[0].spec?.dims?.h || 1) && /[一-龥]{3}/.test(g0.slice(0, cp(c.grp, g0)))) : [];
        if (refs.length) { const ls = refs.flatMap(c => Array(Math.min(c.n, 50)).fill(c.len)).sort((a, b) => a - b); Lref = { L: ls[ls.length >> 1], ids: [...new Set(refs.map(c => c.id))].slice(0, 4), L0: L }; } }
      const Ns = Lref ? 0 : Ns0;
      const per = new Map(); for (const r of rs) { const k = floorKey(r.grp) || r.grp; per.set(k, Math.max(per.get(k) || 0, r.n)); }
      const Np = [...per.values()].reduce((a, b) => a + b, 0), extra = Np - Ns, eg = [...new Set(es.map(e => e.grp))];
      for (const r of rs) { r.st = 'info'; r.inc = false; r.remark = `平面上的柱编号，柱长图上只在剖面/立面里量得到（${eg.slice(0, 3).join('、')}${eg.length > 3 ? ' 等' : ''}）`; }
      if (extra > 0) { const r0 = rs[0];
        if (Lref) for (const e of es) { e.inc = false; e.st = 'dup'; e.remark = `剖面里只画了 ${id} 的一截（${e.len} mm），整根柱已按平面根数和同区域柱高计入，这里不重复计`; }
        S.rows.push({ key: `XC|${id}`, grp: r0.grp, id, tb: r0.tb, spec: r0.spec, specText: r0.specText, mat: r0.mat, len: Lref ? Lref.L : L, n: extra, tbd: !!Lref, tbdUnit: '根', tbdOff: '', pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true,
          remark: Lref ? `平面上标了 ${id} 共 ${extra} 根、量不到长度；剖面里只画了一截（${Lref.L0} mm 等，长短不一），不是整根柱。柱长按同区域按标高算出的柱（${Lref.ids.join('、')}）（截面高相近）的中位数 ${Lref.L} mm 估（可信度：中，请按立面核对）` : `平面上标了 ${id}、量不到长度：柱长按剖面/立面里画得最多的 ${L} mm${cnt.size > 1 ? `（剖面里还有 ${[...cnt.keys()].filter(x => x !== L).join('、')} mm 的，长度不一，请按位置核对）` : ''}；根数按平面数（同一部楼梯/平台各层平面标的同一编号当作同一批柱，按标得最多的那一层：${[...per].map(([k, n]) => k.replace(/\|$/, '') + ' ' + n + ' 根').join('、')}，共 ${Np} 根），扣掉剖面/立面里已画出、已计入的 ${Ns} 根（只按根数扣，没有逐根对位置），其余 ${extra} 根列为推算，请对照平面位置核对` }); } } }
  // 编号只是点标注、但同一张图里已按分区表/推断计入的，不再算“没找到构件线”
  // 只有按檩条分区表、范围标注、整跨编号推出来的同编号构件，才说明这个编号只是“点标注”；直接配上线的同编号构件不算（否则没配上的支撑编号会被悄悄藏掉）
  const incKey = new Set(S.rows.filter(r => r.inc && r.st !== 'x' && (/^I\|/.test(r.key) || (r.pieces || []).some(p => /^(bay|range|leader|same)$/.test(p.how || '')))).map(r => r.grp + '|' + r.id));
  for (const r of S.rows) if (r.st === 'x' && incKey.has(r.grp + '|' + r.id)) { r.st = 'info'; r.remark = '编号标注，长度已按同图中的檩条分区/相邻构件计入'; }
  // 详图、表格、无图名处的编号：同编号已在布置图中计入时，只作引用，不再要求输入
  const incId = new Set(S.rows.filter(r => r.inc).map(r => r.id));
  // 构件详图里画的同编号构件（如吊车梁构件图里的 GDL1 立面）：布置图里已按根数计入时，详图只是说明这根构件，不再重复计
  { const planInc = new Set(S.rows.filter(r => r.inc && !r.detail && r.st !== 'x').map(r => r.id));
    for (const r of S.rows) if (r.detail && /构件图|构件详图/.test(r.grp) && !/钢架|刚架|框架|轴/.test(r.grp) && r.inc && r.st !== 'x' && planInc.has(r.id) && r.id !== '未注明') { r.inc = false; r.st = 'dup'; r.remark = '构件详图中的同编号构件，已在布置图中按根数计入，不重复计'; } }
  for (const r of S.rows) if (r.st === 'x' && (r.detail || /未归属/.test(r.grp)) && incId.has(r.id)) { r.st = 'info'; r.remark = '详图/表格中的引用编号，该构件已在布置图中计入'; }
  for (const r of S.rows) r.cat = r.catFix || defaultCat(r.id, r.tb, r.spec);
  // “4-8轴钢架详图”：一张详图代表 4~8 轴共 5 榀，数量乘榀数
  for (const r of S.rows) { const m = r.grp.match(/^(\d+)\s*[-~～]\s*(\d+)\s*轴.*(钢架|刚架|框架)/); if (m && r.n > 0 && r.id !== '未注明') { const k = Math.abs(+m[2] - +m[1]) + 1; if (k > 1 && k < 40) { r.n *= k; r.remark = (r.remark ? r.remark + '；' : '') + `本详图适用 ${m[1]}~${m[2]} 轴共 ${k} 榀，数量已乘 ${k}`; } } }
  { // 视图里无编号线太多（>30%）时，多半混入了别的图或轮廓线：未注明行默认不计，只提示
    const lab = new Map(), un = new Map();
    for (const r of S.rows) { const L = (r.len || 0) * (r.n || 0); const m = r.id === '未注明' ? un : lab; m.set(r.grp, (m.get(r.grp) || 0) + L); }
    for (const r of S.rows) if (r.id === '未注明' && r.inc && (un.get(r.grp) || 0) > 0.3 * (lab.get(r.grp) || 0)) { r.inc = false; r.remark += '；本图无编号线占比偏高，多半混入了别的图或轮廓线，未计入（已列入提醒）'; r.alertX = true; }
  }
  // 柱脚锚栓：按柱脚锚栓布置图上“6M45”等标注数套数（图上已有柱脚平面规则时不重复）
  // 图上“nM36”“(12M36)”标注数出的锚栓比柱脚平面按编号估的多时，以图上标注为准，柱脚行不再另估锚栓
  const baseBolts = S.rows.filter(r => r.colBase).reduce((s, r) => s + r.n * (rules().bn || 4), 0), textBolts = (R.anchors || []).reduce((s, a) => s + a.n, 0);
  S.anchorText = textBolts > baseBolts;
  // 锚栓材质：图上“M27锚栓-Q235”这类写法；只写到 Q235 时按说明里同牌号带质量等级的写法（如“Q235B钢”）补全，都没有就按 B 级
  const anchorGrade = d => { const TL = R.textList || [], re = new RegExp(`M${d}\\s*(?:锚栓|地脚螺栓|地脚锚栓)\\s*[-—–(（]?\\s*(Q\\d{3})([A-E]?)`);
    for (const t of TL) { const m = t.match(re); if (!m) continue; if (m[2]) return m[1] + m[2]; const g2 = TL.map(x => x.match(new RegExp(m[1] + '([A-E])'))).find(Boolean); return m[1] + (g2 ? g2[1] : 'B'); } return ''; };
  if (R.anchors?.length && S.anchorText) {
    const by = new Map(); for (const a of R.anchors) { const t = by.get(a.d) || by.set(a.d, { n: 0, title: a.title }).get(a.d); t.n += a.n; }
    for (const [d, t] of by) { const L = Math.round(32 * d / 10) * 10; const sp = parseSpec('Φ' + d);
      S.rows.push({ key: `A|${d}`, grp: t.title, id: `M${d}锚栓`, tb: null, spec: sp, specText: sp?.text || '', mat: anchorGrade(d), anchorMat: anchorGrade(d), len: L, n: t.n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, anchor: true, cat: `M${d}地脚锚栓`,
        remark: `套数 ${t.n} 是从「${t.title}」上的“nM${d}”标注数出来的（图上确认）；锚栓长度图上没有直接写，按 32d≈${L}mm 估，请按柱脚详图核对后确认` }); } }
  // 图上没写“4M24”这类个数时：柱脚平面上的柱脚编号个数 × 该柱脚详图里画的锚栓孔数（推算，需确认）
  if (!S.anchorText && (R.baseAnchors || []).length) {
    const by = new Map();
    // 个别柱脚详图没读到锚栓直径：按同一张柱脚平面里读到的、柱脚个数最多的那种直径估（推算，写明）
    const dW = new Map(); for (const a of R.baseAnchors) if (a.d) dW.set(a.d, (dW.get(a.d) || 0) + a.bases); const dDef = [...dW].sort((x, y) => y[1] - x[1])[0]?.[0] || 0;
    for (const a of R.baseAnchors) { const k = a.d || dDef; const t = by.get(k) || by.set(k, { n: 0, parts: [], L: a.L, Lwhy: a.Lwhy, title: a.title }).get(k);
      t.n += a.bases * a.holes; t.parts.push(`${a.id} ${a.bases} 个×${a.holes} 孔${!a.d && dDef ? `（详图里没读到直径，按同图柱脚最多的 M${dDef} 估）` : ''}`); if (!t.L && a.L) { t.L = a.L; t.Lwhy = a.Lwhy; } }
    for (const [d, t] of by) {
      if (!d) { S.rows.push({ key: 'BA|0', grp: t.title, id: '柱脚锚栓（规格未读到）', tb: null, spec: null, specText: '', mat: '', len: null, n: t.n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'info', inc: false, anchor: true, cat: '地脚锚栓',
        remark: `${t.parts.join('、')}：详图里画了孔，但没读到“M××锚栓”规格（可能是埋件锚筋），未计入，请核对` }); continue; }
      const L = t.L || Math.round(32 * d / 10) * 10; const sp = parseSpec('Φ' + d);
      S.rows.push({ key: `BA|${d}`, grp: t.title, id: `M${d}锚栓`, tb: null, spec: sp, specText: sp?.text || '', mat: anchorGrade(d), anchorMat: anchorGrade(d), len: L, n: t.n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, anchor: true, cat: `M${d}地脚锚栓`,
        remark: `图上没写锚栓个数：按柱脚平面上各柱脚编号的个数 × 柱脚详图里画的锚栓孔数推算（${t.parts.join('、')}），共 ${t.n} 根；长度${t.L ? '按' + t.Lwhy + '=' + L + 'mm' : '图上没读到，按 32d≈' + L + 'mm 估'}；只算锚杆，螺母、垫板另计；请按柱脚详图核对后确认` }); }
    S.anchorText = true; }
  // 柱脚板件按柱脚详图逐块量（底板、加劲板、抗剪键）：每个柱脚编号一行，数量 = 柱脚平面上这个编号的个数；
  //   量不全的件写进备注和“提醒”，不猜；柱节点板比例里扣掉这部分（见 footCut）
  //   按图（文字、图面量取）的板件一行；推算的板件（统一高度、同厚度另一处标注、立面板宽对不上的板厚、只找到一根线的抗剪键）另起一行，列进推算项
  for (const f of (R.baseFeet || [])) { if (!f.bases || !(f.kg > 0 || f.kgQ > 0)) continue;
    for (const q of [false, true]) { const ps = f.plates.filter(p => !!p.est === q), kg = q ? f.kgQ || 0 : f.kg; if (!ps.length || !(kg > 0)) continue;
      const g = new Map(); for (const p of ps) { const key = p.wPerM ? `${p.name} L${p.L}` : `${p.name}-${p.t}x${p.W}x${p.L}`; const o = g.get(key) || g.set(key, { p, q: 0 }).get(key); o.q += p.q || 1; }
      const list = [...g].map(([k, o]) => `${k}${o.q > 1 ? ' ×' + o.q : ''}`), ests = [...new Set(ps.map(p => p.est).filter(Boolean))];
      const sp = { kind: 'SUM', dims: { parts: [] }, text: `${f.id}柱脚${q ? '（推算）' : ''}：${list.slice(0, 3).join('，')}${list.length > 3 ? ` 等 ${ps.length} 块` : ''}`, A: 0, wPerM: kg, sPerM: 0 };
      S.rows.push({ key: `FT${q ? 'Q' : ''}|${f.id}`, grp: f.title || '柱脚详图', id: `${f.id}柱脚板件${q ? '（推算）' : ''}`, tb: null, spec: sp, specText: sp.text, mat: '', len: 1000, n: f.bases, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: q || f.miss.length ? 'q' : 'ok', inc: true, catFix: '钢柱', sumFix: '钢柱', footDet: f, footEst: q,
        remark: `按柱脚详图「${f.detail || f.id}」逐块量（放大 ${f.scale >= 1 ? Math.round(f.scale) : f.scale} 倍）${q ? '，以下板件是推算的' : ''}：${list.join('；')}，每个约 ${kg.toFixed(1)} kg；个数 ${f.bases} 按柱脚平面上的“${f.id}”数${f.alias ? `（没有自己的详图，用 ${f.alias} 的）` : ''}` +
          (q ? `；推算依据：${ests.join('；')}` : '') + (!q && f.notes.length ? `；注意：${f.notes.join('；')}` : '') + (!q && f.miss.length ? `；没量出来、没算的：${f.miss.join('；')}` : '') }); } }
  // 刚架梁柱节点按节点详图逐块量（端板、端板加劲肋）：每个节点一行，个数 = 刚架立面里这个节点的索引数 × 榀数；
  //   推算的（块数按常用构造、立面里没找到侧面的）另起一行；刚架梁、刚架柱的节点板比例里扣掉这部分（见 nodeCut）
  for (const nd of (R.frameNodes?.nodes || [])) { if (!nd.uses) continue;
    for (const q of [false, true]) { const ps = nd.plates.filter(p => !!p.est === q), kg = q ? nd.kgQ : nd.kg; if (!ps.length || !(kg > 0)) continue;
      const colW = ps.filter(p => p.col).length, cat = colW > ps.length / 2 ? '钢柱' : '钢梁';
      const list = ps.map(p => `${p.name}-${p.t}x${p.W}x${p.L}${p.q > 1 ? ' ×' + p.q : ''}`), ests = [...new Set(ps.map(p => p.est).filter(Boolean))];
      const fr = Object.entries(nd.byFrame).map(([id, m]) => `${id} ${m} 处`).join('、');
      const sp = { kind: 'SUM', dims: { parts: [] }, text: `节点${nd.n}${q ? '（推算）' : ''}：${list.slice(0, 2).join('，')}${list.length > 2 ? ` 等` : ''}`, A: 0, wPerM: kg, sPerM: 0 };
      S.rows.push({ key: `ND${q ? 'Q' : ''}|${nd.n}`, grp: '刚架节点详图', id: `节点${nd.n}板件${q ? '（推算）' : ''}`, tb: null, spec: sp, specText: sp.text, mat: '', len: 1000, n: nd.uses, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: q || nd.miss.length ? 'q' : 'ok', inc: true, catFix: cat, sumFix: cat, nodeDet: nd, nodeEst: q, nodeCat: cat,
        remark: `按节点详图「${nd.n}」逐块量（放大 ${nd.k >= 1 ? Math.round(nd.k) : nd.k} 倍）${q ? '，以下板件是推算的' : ''}：${ps.map(p => `${p.name}-${p.t}x${p.W}x${p.L}${p.q > 1 ? ' ×' + p.q : ''}（${p.why}）`).join('；')}，每个节点约 ${kg.toFixed(1)} kg；个数 ${nd.uses} = 刚架立面里的索引（${fr}）× 各榀刚架榀数` +
          (q ? `；推算依据：${ests.join('；')}` : '') + (!q && nd.notes.length ? `；注意：${nd.notes.join('；')}` : '') + (!q && nd.miss.length ? `；没量出来、没算的：${nd.miss.join('；')}` : '') }); } }
  // 锚栓垫板：柱脚详图里写了“垫板-25x160x160，孔d0=58”的，按孔径找对应直径的锚栓（孔径比锚栓大 1~6mm，取最接近的），每根锚栓一块；
  //   同一孔径有几种垫板时按出现次数最多的那种（次数一样取平均），写进备注
  if ((R.anchorWashers || []).length) for (const r of [...S.rows]) { if (!r.anchor || !r.inc || !r.spec || r.spec.kind !== 'ROD' || !r.n) continue; const d = r.spec.dims.d;
    const ws = R.anchorWashers.filter(w => w.d0 - d >= 1 && w.d0 - d <= 6); if (!ws.length) continue; const dm = Math.min(...ws.map(w => w.d0)); const c = new Map();
    for (const w of ws.filter(w => w.d0 === dm)) { const k = `${w.t}x${w.a}x${w.b}`; const o = c.get(k) || c.set(k, { w, n: 0 }).get(k); o.n++; }
    const top = [...c.values()].sort((a, b) => b.n - a.n), best = top.filter(o => o.n === top[0].n).map(o => o.w);
    const kg = best.reduce((a, w) => a + (w.a * w.b - Math.PI / 4 * w.d0 * w.d0) * w.t * RHO / 1e9, 0) / best.length;
    const txt = best.map(w => `-${w.t}x${w.a}x${w.b}`).join(' / ');
    const sp = { kind: 'SUM', dims: { parts: [] }, text: `垫板${txt}（孔${dm}）`, A: 0, wPerM: kg, sPerM: 0 };
    S.rows.push({ key: `AW|${d}`, grp: r.grp, id: `M${d}锚栓垫板`, tb: null, spec: sp, specText: sp.text, mat: 'Q235B', len: 1000, n: r.n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, catFix: '锚栓垫板', sumFix: '锚栓垫板', washer: true,
      remark: `柱脚详图里写了“${best[0].text}”${best.length > 1 ? '等（同孔径几种垫板次数一样，取平均）' : ''}：按孔径 ${dm} 对应 M${d} 锚栓，每根锚栓一块，共 ${r.n} 块，每块约 ${kg.toFixed(1)} kg（扣孔）` }); }
  // 外包式柱脚：钢柱伸入基础顶以下的外包段，图上一般只在大样里画，按截面高度的倍数估长度（推算，需确认）
  if (R.footEncased) { const ek = +($('ek')?.value) || 3;
    // 只对“从基础顶算起”的底层柱补：柱长从基础顶量起时，基础顶以下到柱底板的那段钢柱没算到
    for (const r of [...S.rows]) { if (r.st === 'x' || r.st === 'info' || !r.spec || !r.len || !isColId(r.id) || !/基础顶/.test(r.grp)) continue;
      const d = r.spec.dims, h = d.h || d.D || d.b; if (!h) continue; const k = /^(H|H2)$/.test(r.spec.kind) ? ek * 2.5 / 3 : ek; const L = Math.round(k * h / 10) * 10;
      S.rows.push({ key: `E|${r.grp}|${r.id}`, grp: r.grp, id: r.id + '（外包段）', tb: r.tb, spec: r.spec, specText: r.specText, mat: r.mat, len: L, n: r.n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, cat: r.cat, encased: true,
        remark: `图中有“外包式柱脚”大样：钢柱伸入基础顶以下的外包段长度图上没有直接标出，按截面高度 ${h}mm × ${+k.toFixed(2)} ≈ ${L}mm 估（参照 GB 51055 外包高度：箱形/管柱≥3h，H形≥2.5h；本段是基础顶以下到柱底板的钢柱），请按柱脚大样核对` }); } }
  // 图中提到、但布置图上没有编号数量的构件：给出建议值（可改），用户确认后计入
  { const mk = (key, grp, id, specText, n, len, cat, remark) => { const sp = parseSpec(specText || ''); S.rows.push({ key, grp, id, tb: null, spec: sp, specText: specText || '', mat: '', len, n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, cat, proposal: true, remark }); };
    const has = nm => (R.mentions || []).some(m => m.name.startsWith(nm));
    if (has('女儿墙柱') && !S.rows.some(r => /女儿墙/.test(r.cat || ''))) {
      const pp = R.parapet || {}; let spec = pp.spec || ''; const full = [...R.specMap.values()].map(v => v[0].spec?.text || '').find(t => spec && t.replace(/\s/g, '').toUpperCase().startsWith(spec.replace(/\s/g, '').toUpperCase()));
      if (full) spec = full; const top = pp.top, ct = R.levels['柱顶'] ?? R.levels['屋面']; const H = top && ct && top > ct ? Math.round((top - ct) * 1000) : 1500; const n = pp.perim || 0;
      mk('M|女儿墙柱', '图中提到的构件（建议值，可改）', '女儿墙柱', spec || 'HW200X200X8X12', n, H, '女儿墙柱',
        `建议值：规格${pp.spec ? '取自“女儿墙柱（' + pp.spec + '）”' : '图上没写，暂按 HW200X200X8X12'}；高度${top && ct ? `= 女儿墙顶标高 ${top} − 柱顶 ${ct}` : '图上没找到女儿墙顶标高，暂按 1500mm'}；根数按柱平面图周边一圈的柱数 ${n} 根（若只有部分外墙有女儿墙，请改根数）`); }
    // 楼梯构件表里写“梯段”的编号（梯段 = 两侧各一根梯斜梁 + 踏步）：剖面上一个梯段只画了一侧的梯斜梁，按 2 根计，列为推算待确认
    if (R.stairFlight && R.stairId) for (const r of S.rows) if (r.id === R.stairId && /剖面/.test(r.grp) && !r._flight2 && (r.st === 'ok' || r.st === 'q')) {
      r._flight2 = true; r.n *= 2; r.st = 'q'; r.remark = '梯段两侧各一根梯斜梁，剖面上只画了一侧，按 2 根计（推算，请按楼梯详图核对）'; }
    // 楼梯花纹钢板：楼梯平面图上有尺寸的，按平面尺寸算梯段（踏面+踢面）和平台（R.stairPlates）；这一侧（室内/室外）就不再按梯斜梁长度估踏步
    const spDone = new Set();
    for (const st of R.stairPlates || []) { const nm = st.out ? '室外' : '室内', sum = `${nm}钢梯-花纹钢板`, t = st.thk; spDone.add(st.out);
      const pat = st.pat || '扁豆形', kgTxt = `单重按 GB/T 33974 花纹钢板${pat}${st.patGuess ? '（图上没写花纹形状，按最常用的扁豆形）' : ''} ${st.kgm2 || ''} kg/m²`;
      const Lf = st.run + (st.risers === false ? 0 : st.rise);
      if (st.Af > 0) { mk(`M|梯段板|${st.name}`, '楼梯花纹钢板（按楼梯平面尺寸推算）', `${st.name} 梯段花纹钢板`, `花纹钢板PL${t}x${st.w}（${pat}）`, st.nF, Lf, `${nm}钢梯`,
          `按「${st.main}」等楼梯平面的尺寸推算：${st.how}；` + (st.flights ? `各跑（水平长 + ${st.risers === false ? '0' : '一跑高'}）：${st.flights.map(f => `${f.run}+${st.risers === false ? 0 : f.rise}`).join('、')}，平均每跑 ${Lf} mm（${st.riserWhy || ''}）` : st.risers === false ? `每跑 = 水平长 ${st.run}（${st.tdep}×${st.nT}），只算踏面（${st.riserWhy}）` : `每跑 = 水平长 ${st.run}（${st.tdep}×${st.nT}）+ 一跑高 ${st.rise}${st.riseFrom === 'lv' ? '' : '（没找到标高，按每步 160 估）'} = ${Lf} mm（${st.riserWhy || '梯段花纹钢板折成踏面 + 踢面'}）`) + `，宽 ${st.w}；板厚 ${t}${st.thkGuess ? '（图上没写，按 5）' : ''} mm；${kgTxt}`);
        S.rows[S.rows.length - 1].sumFix = sum; }
      if (st.Al > 0) { mk(`M|平台板|${st.name}`, '楼梯花纹钢板（按楼梯平面尺寸推算）', `${st.name} 平台花纹钢板`, `花纹钢板PL${t}x${st.wTot}（${pat}）`, st.nL, st.dL, `${nm}钢梯`,
          `平台进深取梯段两头的尺寸（${st.lands.join('、')}，同一头取大的）平均 ${st.dL} mm，宽取楼梯总宽 ${st.wTot} mm；${st.sec ? `中间平台 = 跑数 ${st.nF} − 1，最上面一跑落到楼层（楼层板另算）` : '每跑落到一个平台（中间平台或楼层平台）'}，共 ${st.nL} 块；板厚 ${t} mm；${kgTxt}`);
        S.rows[S.rows.length - 1].sumFix = sum; } }
    // 楼梯构件（梯斜梁 TL、平台梁 PTL、梯柱 TZ）：楼梯平面上只写了编号、没画能量的线时，按楼梯平面尺寸推算
    //   梯斜梁 = 每跑两侧各一根 × 斜长（水平长、一跑高按楼梯平面尺寸和标高）；平台梁 = 楼梯总宽 × 该楼梯平面里标的最多个数；梯柱 = 一跑高 × 最多个数
    //   图名写了几部楼梯（“LT5、LT6 平面图”）就乘几；梯段花纹钢板同样乘
    { const base = t => String(t || '').replace(/\s*[±+\-]?\d+\.\d{3}\s*m?\s*标高.*$/, '').replace(/\s*平面.*$/, '').trim();
      const multOf = k => Math.max(1, (k.match(/LT\s*\d+/gi) || []).length);
      const G = new Map(); for (const st of R.stairPlates || []) { const k = base(st.titles?.[0] || st.name); (G.get(k) || G.set(k, []).get(k)).push(st); }
      for (const [k, sts] of G) { let m = multOf(k), mWhy = `图名写了 ${m} 部楼梯（${k}）`;
        // 图名没写几部、整套图只有这一部（“楼梯通用”）：按柱脚/柱平面里标“梯柱”的柱脚编号（及“余同”的同样大小柱）数出全楼梯柱根数 ÷ 每部楼梯的梯柱数
        const SC = R.stairCols; if (m === 1 && G.size === 1 && SC && SC.n >= 2) { const per = sts.find(st => st.cols?.n)?.cols.n || 1, m2 = Math.round(SC.n / per);
          if (m2 >= 2 && Math.abs(m2 * per - SC.n) < 0.5) { m = m2; mWhy = `「${SC.title}」里梯柱柱脚 ${SC.id} 共 ${SC.n} 处、每部楼梯 ${per} 根梯柱，按 ${m} 部楼梯计（推算，请核对）`; } }
        const tset = new Set(sts.flatMap(st => st.titles || []));
        if (m > 1) for (const r of S.rows) if (r.proposal && /楼梯花纹钢板/.test(r.grp) && sts.some(st => r.id.startsWith(st.name + ' '))) { if (!r._m) { r._m = m; r.n *= m; r.remark += `；${mWhy}，按 ${m} 部计`; } }
        // 按梯柱数推出的部数：楼梯图上已经量到的构件（梯梁、梯柱等）也按部数乘
        if (m > 1 && /梯柱柱脚/.test(mWhy)) { const shS = new Set(sts.flatMap(st => st.titles || []).map(t => (R.titleInfo || []).find(x => x.text === t)?.sheet));
          for (const r of S.rows) { if (r._m || !r.inc || !(tset.has(r.grp) || (/剖面/.test(r.grp) && shS.has((R.titleInfo || []).find(x => x.text === r.grp)?.sheet)))) continue; r._m = m; r.n *= m; r.remark = (r.remark ? r.remark + '；' : '') + `${mWhy}，按 ${m} 部计`; } }
        const nF = sts.reduce((a, st) => a + (st.nF || 0), 0), run = Math.max(...sts.map(st => st.run || 0)), rise = Math.max(...sts.map(st => st.rise || 0)), wTot = Math.max(...sts.map(st => st.wTot || 0));
        if (!nF || !run || !rise) continue;
        const fls = sts.find(st => st.flights)?.flights, slope = Math.round(Math.hypot(run, rise) / 5) * 5;
        const slopeSum = fls ? fls.reduce((a, f) => a + Math.hypot(f.run, f.rise), 0) : null;
        // 楼梯构件表里的编号：楼梯平面里写的，和同一张图纸上楼梯剖面里写的（梯段、梯柱常只在剖面里标）
        const shSet = new Set(sts.flatMap(st => st.titles || []).map(t => (R.titleInfo || []).find(x => x.text === t)?.sheet));
        const inSec = r => /剖面/.test(r.grp) && shSet.has((R.titleInfo || []).find(x => x.text === r.grp)?.sheet);
        const by = new Map(); for (const r of S.rows) { if (!(tset.has(r.grp) || inSec(r)) || !(r.st === 'x' || (r._stmSec && inSec(r))) || !r.tb?.spec?.wPerM) continue; const nm = (r.tb.name || '') + ' ' + (r.tb.rowText || '');
          const kind = /平台梁|休息平台梁/.test(nm) || /^PTL/i.test(r.id) ? 'P' : /梯柱|平台柱|楼梯柱/.test(nm) || /^TZ/i.test(r.id) ? 'Z' : /梯梁|斜梁|梯段/.test(nm) || /^TL/i.test(r.id) ? 'L' : null; if (!kind) continue;
          const o = by.get(r.id) || by.set(r.id, { kind, tb: r.tb, max: 0, maxPlan: 0, rows: [] }).get(r.id); o.max = Math.max(o.max, r.n); if (tset.has(r.grp)) o.maxPlan = Math.max(o.maxPlan, r.n); o.rows.push(r); }
        const zc = sts.map(st => st.cols).find(Boolean);
        for (const [id, o] of by) { let n, len, how;
          if (o.kind === 'L') { n = 2 * nF * m; len = fls ? Math.round(slopeSum / nF / 5) * 5 : slope; how = fls ? `每跑两侧各一根，共 ${nF} 跑${m > 1 ? ` × ${m} 部` : ''}；斜长按剖面逐跑算 ${fls.map(f => `√(${f.run}²+${f.rise}²)`).join('、')}，平均 ${len} mm` : `每跑两侧各一根，共 ${nF} 跑${m > 1 ? ` × ${m} 部` : ''}；斜长 = √(水平长 ${run}² + 一跑高 ${rise}²) ≈ ${slope} mm`; }
          else if (o.kind === 'P') { if (!wTot) continue; const k0 = o.maxPlan || o.max; n = k0 * m; len = wTot; how = `长按楼梯总宽 ${wTot} mm，根数取这部楼梯各层平面里标得最多的 ${k0} 处${m > 1 ? ` × ${m} 部` : ''}`; }
          else if (zc && zc.H) { n = (zc.n || o.max) * m; len = zc.H; how = `高按楼梯剖面里梯柱从底到顶量的 ${zc.H} mm，根数按楼梯平面里画的柱 ${zc.n || o.max} 根${m > 1 ? ` × ${m} 部` : ''}`; }
          else { n = o.max * m; len = rise; how = `高按一跑高 ${rise} mm（撑中间平台），根数取各层平面里标得最多的 ${o.max} 处${m > 1 ? ` × ${m} 部` : ''}`; }
          const shared = o.rows.some(r => r._stmSec);
          for (const r of o.rows) { r.st = 'dup'; if (inSec(r)) r._stmSec = true; r.remark = '楼梯平面里只写了编号，已按楼梯尺寸推算（见同编号推算行）'; }
          if (shared) how += `；${id} 只在同一张图的楼梯剖面里标了一次，这部楼梯平面尺寸、跑数和剖面一致，按同样配置计`;
          S.rows.push({ key: `STM|${k}|${id}`, grp: `${k} 楼梯构件（按楼梯平面尺寸推算）`, id, tb: o.tb, spec: o.tb.spec, specText: o.tb.spec.text, mat: o.tb.mat || '', len, n, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, tbd: true, tbdOff: '',
            remark: `楼梯平面上只写了 ${id}（${o.tb.name || ''}）编号、没画能量的线：${how}（推算，请按楼梯详图核对）` }); }
        // 同一部楼梯的各层平面、剖面画的是同一批梯梁：①已按楼梯尺寸推算了全部梯斜梁的编号（如 TL1），平面/剖面里量到的这根线只是它的投影或其中一段，不再另算；
        //   ②整套图只有这一部楼梯时，剖面里量到的梁、平面里同编号已经量过的，是同一根梁的另一个视图，不再另算（几部楼梯共用一张剖面图时分不清是哪部的，不动）
        { const stm = new Set(S.rows.filter(r => r.key && r.key.startsWith(`STM|${k}|`) && r.inc && /^L/.test(by.get(r.id)?.kind || '')).map(r => r.id));
          const inPlan = new Set(S.rows.filter(r => r.inc && tset.has(r.grp) && r.st !== 'dup').map(r => r.id));
          for (const r of S.rows) { if (!r.inc || r.st === 'dup' || !(tset.has(r.grp) || inSec(r)) || (r.key || '').startsWith('STM|')) continue;
            if (stm.has(r.id)) { r.inc = false; r.st = 'dup'; r.remark = (r.remark ? r.remark + '；' : '') + `楼梯${inSec(r) ? '剖面' : '平面'}里量到的 ${r.id} 是梯斜梁的投影/其中一段，梯斜梁已按楼梯尺寸整根推算（见同编号推算行），这里不再另算`; continue; }
            if (G.size === 1 && inSec(r) && inPlan.has(r.id)) { r.inc = false; r.st = 'dup'; r.remark = (r.remark ? r.remark + '；' : '') + `楼梯剖面里的 ${r.id} 和楼梯平面里量到的是同一根梁（另一个视图），按平面计，这里不再另算`; } } }
        // 楼梯栏杆：按米数算，长度跟梯段斜长走（和梯斜梁一样逐跑算斜长）：
        //   两跑并排（楼梯总宽 ≥ 2 × 梯段宽）的，每跑靠梯井一侧一道（靠墙一侧一般是墙或主体围护，不算）；单跑（总宽 < 2 × 梯段宽）的两侧各一道；
        //   最上一层楼梯井口边加一道水平护栏，长 = 楼梯总宽 − 梯段宽；单重同平台栏杆
        { const w = Math.max(...sts.map(st => st.w || 0)), two = wTot && w && wTot >= 1.8 * w, sides = two ? 1 : 2;
          const Lfl = fls ? slopeSum : nF * Math.hypot(run, rise), top = two ? Math.max(0, wTot - w) : 0, L = Math.round((Lfl * sides + top) / 10) * 10;
          if (L > 0) { const rk = CRANE_ACC.railKgM, out1 = sts.some(st => st.out), nm = out1 ? '室外' : '室内', sp2 = { kind: 'SUM', dims: { parts: [] }, text: `栏杆 ${rk}kg/m`, A: 0, wPerM: rk, sPerM: 0 };
            S.rows.push({ key: `STR|${k}`, grp: `${k} 楼梯构件（按楼梯平面尺寸推算）`, id: '楼梯栏杆', tb: null, spec: sp2, specText: sp2.text, mat: 'Q235B', len: L, n: m, pieces: [], pts: [], colEnds: 0, beamEnds: 0, st: 'q', inc: true, catFix: `${nm}钢梯栏杆`, sumFix: `${nm}钢梯栏杆`, tbd: true, tbdOff: '', stairRail: out1 ? 'o' : 'i',
              remark: `楼梯栏杆按梯段斜长算米数：${fls ? `各跑斜长 ${fls.map(f => Math.round(Math.hypot(f.run, f.rise))).join('、')}` : `${nF} 跑 × 斜长 ${Math.round(Math.hypot(run, rise))}`} mm，${two ? `两跑并排（总宽 ${wTot} ≥ 2 × 梯段宽 ${w}），每跑靠梯井一侧一道；靠墙一侧没算；最上一层梯井口水平护栏 ${wTot}−${w}=${top} mm` : '单跑，两侧各一道'}；合计 ${fmt(L / 1000, 1)} m${m > 1 ? ` × ${m} 部` : ''}；单重按 ${rk} kg/m 估（含立柱、扶手、中横杆），请按楼梯详图核对` }); } } } }
    if (has('钢梯') && R.tread) {
      // 室内、室外钢梯分开估（剖面是从室外钢梯平面剖的就算室外），踏步是花纹钢板时归“室内/室外钢梯-花纹钢板”（同手算汇总）
      const sid = R.stairId, chk = (R.textList || []).some(t => /踏步/.test(t) && /花纹/.test(t)), sf = r => r.inc && sid && r.id === sid && /剖面/.test(r.grp);
      const parts = [[false, '室内'], [true, '室外']].filter(([o]) => !spDone.has(o)).map(([o, nm]) => ({ nm, Ls: S.rows.filter(r => sf(r) && stairOut(r) === o).reduce((s, r) => s + (r.len || 0) * r.n, 0) })).filter(o => o.Ls > 0);
      for (const { nm, Ls } of parts) { const nT = Math.round(Ls / 2 * 0.85 / 280);
        mk(`M|踏步|${nm}`, '图中提到的构件（建议值，可改）', `${nm}钢梯踏步板`, `${chk ? '花纹钢板' : ''}PL${R.tread}x280`, nT, 1200, `${nm}钢梯`,
          `建议值：图中写“踏步${R.tread}mm厚${chk ? '花纹' : ''}钢板”；踏步数 ≈ ${nm}钢梯剖面里的梯斜梁 ${sid || ''} 总长 ${Ls}mm ÷ 2 根 × 0.85 ÷ 每步 280mm；踏步宽按 1200mm；楼梯平台板没有估，请按楼梯详图核对`);
        S.rows[S.rows.length - 1].sumFix = `${nm}钢梯${chk ? '-花纹钢板' : ''}`; } }
    // 典型雨篷（结构图只画一跨）：一跨的构件 × 处数；处数、每处宽度取一起上传的建筑平面里同样大小的雨篷投影（R.typCanopy、S.extraCanopy）
    S.canopyNote = [];
    const tcSeen = new Set();
    for (const tc0 of R.typCanopy || []) {
      // 同一个典型雨篷在几张图上各画了一遍（如两张屋面檩条布置图旁都画了“雨蓬一结构布置图”）：只算一次
      const sig = [tc0.title, tc0.beams.spec, tc0.purlins.map(p => p.spec).join('/'), tc0.beams.n].join('|'); if (tcSeen.has(sig)) continue; tcSeen.add(sig);
      let tc = tc0;
      const ws = tc.widths.length ? tc.widths : [tc.Wdraw], wMin = 0.75 * Math.min(...ws), wMax = 1.25 * Math.max(...ws);
      // 没有尺寸标注（不按比例画）：宽、挑出都量不准，取建筑图里贴墙、宽 3~15 m（占一个柱跨）、挑出不超过 3 m 的雨篷投影；挑出取这些投影的中位数，图上长度按它换算
      const fit = tc.noScale ? it => it.attached !== false && it.w >= 3000 && it.w <= 15000 && it.d >= 600 && it.d <= 3000
        : it => it.attached !== false && it.d >= 0.7 * tc.D && it.d <= 1.3 * tc.D && it.w >= wMin && it.w <= wMax; // 贴着外墙、挑出深度和宽度都和典型跨对得上
      let best = null; for (const g of S.extraCanopy || []) { const its = g.items.filter(fit); if (!its.length) continue; const pref = /一层|首层|底层/.test(g.title) ? 1 : 0;
        if (!best || its.length > best.its.length || (its.length === best.its.length && pref > best.pref)) best = { g, its, pref }; }
      if (tc.noScale && best) { const dl = best.its.map(it => it.d).sort((a, b) => a - b), Dm = dl[Math.floor(dl.length / 2)], kk = tc.Lb / Dm;
        tc = Object.assign({}, tc, { D: Dm, k: kk, beams: Object.assign({}, tc.beams, { len: Dm }), struts: Object.assign({}, tc.struts, { len: Math.round(tc.struts.len / kk) }), ties: Object.assign({}, tc.ties, { list: tc.ties.list.map(t => ({ dx: t.dx, dy: t.dy / kk })) }) }); }
      const D = tc.D;
      const items = best ? best.its : [{ w: ws[0], where: '' }], N = items.length;
      const byW = new Map(); for (const it of items) { const w = Math.round(it.w / 100) * 100; byW.set(w, (byW.get(w) || 0) + 1); }
      const wTxt = [...byW].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${n} 处宽 ${fmt(w / 1000, 1)} m`).join('、');
      // 图上比例量出来的尺寸明显不像雨篷（挑出不到 0.6 m 或宽不到 1.5 m）：多半是标注比例不对，提醒
      const odd = D < 600 || ws[0] < 1500 ? `；按图上比例量出来挑出 ${fmt(D / 1000, 2)} m、宽 ${fmt(ws[0] / 1000, 1)} m，不像实际尺寸（可能这张图没按比例画），这处的重量不可靠` : '';
      const src = best ? `建筑图「${best.g.title}」（${best.g.src || ''}）里挑出 ${fmt(D / 1000, 2)} m 左右、宽和典型跨相当的雨篷投影共 ${N} 处（${items.map(it => it.where).filter(Boolean).join('、')}），${wTxt}` : `图上只画了一跨，没写有几处，也没有一起上传建筑平面，暂按 1 处（宽 ${fmt(ws[0] / 1000, 1)} m）计${tc.noScale ? '；图上没有尺寸标注，挑出按图上长度估，不可靠，请把建筑平面一起上传' : odd}`;
      const why = `「${tc.title}」只画了一跨（${tc.why}）；${src}`;
      const bSp = parseSpec(tc.beams.spec || ''), bF = bSp?.dims?.b || 0, g0 = tc.title;
      if (tc.beams.spec && tc.beams.n) mk(`T|梁|${g0}`, g0, '雨篷梁', tc.beams.spec, tc.beams.n * N, tc.beams.len, '雨棚梁', `${why}；每处 ${tc.beams.n} 根，长按挑出 ${tc.beams.len} mm，截面取「${tc.sect || g0}」`);
      for (const p of tc.purlins) if (p.spec) for (const [w, n] of byW) mk(`T|檩|${g0}|${p.spec}|${w}`, g0, '雨篷檩条', p.spec, n, Math.max(0, w - bF), '雨篷檩条', `${why}；每处 1 根，长 = 雨篷宽 ${w} − 梁翼缘 ${bF}`);
      if (tc.struts.n && tc.struts.spec) mk(`T|撑|${g0}`, g0, '撑杆', tc.struts.spec, tc.struts.n * N, tc.struts.len, '雨篷撑杆', `${why}；每处 ${tc.struts.n} 根（图上画的），长 ${tc.struts.len} mm（按图上比例量），规格取说明“${(tc.notes.find(x => /撑杆/.test(x)) || '').slice(0, 30)}”`);
      if (tc.ties.n && tc.ties.d) for (const [w, n] of byW) { const L = Math.round(tc.ties.list.reduce((a, t) => a + Math.hypot(t.dx * w / tc.W0, t.dy), 0) / tc.ties.list.length);
        mk(`T|拉|${g0}|${w}`, g0, '斜拉条', `Φ${tc.ties.d}`, tc.ties.n * tc.ties.layers * n, L, '斜拉条', `${why}；每处 ${tc.ties.n} 道${tc.ties.layers > 1 ? ` × ${tc.ties.layers} 层（说明“${(tc.notes.find(x => /拉条/.test(x)) || '').slice(0, 24)}”）` : ''}，长按宽 ${w} 的跨里斜向量`); }
      for (const r of S.rows) if (r.key.startsWith(`T|`) && r.grp === g0) r.sumFix = /梁/.test(r.id) ? '雨棚梁' : /拉条/.test(r.id) ? '圆钢拉条' : '雨棚檩条';
      // 这张图（和它的剖面）原来按线读出的行不再重复计
      for (const r of S.rows) if ((r.grp === g0 || r.grp === tc.sect) && !r.key.startsWith('T|') && r.st !== 'info') { r.inc = false; r.st = 'info'; r.remark = `已按典型雨篷整体计入（一跨构件 × ${N} 处，见“雨篷梁/雨篷檩条/撑杆/斜拉条”行）`; }
      S.canopyNote.push({ title: g0, N, why, kg: 0, found: !!best }); }
    // 图上已经画了拉条线、按拉条算过的（直拉条/斜拉条行），“折件拉条”只是说明拉条的做法，不再另估
    if (has('折件') && !S.rows.some(r => !r.proposal && /拉条/.test(r.cat || '') && (r.len || 0) > 0)) {
      const Lp = S.rows.filter(r => (r.inc || r.pend) && /屋面檩条/.test(r.cat || '')).reduce((s, r) => s + (r.len || 0) * r.n, 0);
      const n = Math.round(Lp / 1500);
      mk('M|折件', '图中提到的构件（建议值，可改）', '折件拉条', 'L35X1.5', n, 1000, '屋面折件拉条（镀锌）',
        `建议值：图中写有“折件拉条”，规格图上未写，按常用 L35×1.5 折件；根数 ≈ 屋面檩条总长 ${Math.round(Lp / 1000)}m ÷ 1.5m，每根长按檩距 1000mm，请按檩条布置图核对`); }
  }
  // 楼层平面柱和刚架柱同一位置：平面柱较轻的这一段不另算；平面柱较重的按它的截面算全高，刚架详图里同一根柱相应减掉（按刚架详图同截面、同长度的柱行依次扣）
  { const cut = new Map();
    for (const r of S.rows) { if (!r.onFrame || !r.inc) continue; const o = r.onFrame;
      if (r.frameDup && o.seg) { r.inc = false; r.st = 'dup'; r.remark = `和刚架柱同一位置（${o.axis} 轴），刚架详图里这根柱有一段就是 ${o.seg}（和本图截面相同），是同一根柱的那一段，已在刚架里算过，这里不再另算`; continue; }
      if (r.frameDup) { r.inc = false; r.st = 'dup'; r.remark = `和刚架柱同一位置（${o.axis} 轴），是同一根柱，已按刚架详图的柱（${o.frameSpec}，全高 ${o.frameLen}mm）计，这里不再另算；注意截面不一致：本图 ${r.spec?.text || ''}，刚架详图 ${o.frameSpec}，请核对`; continue; }
      r.st = 'q'; r.tbd = true; r.tbdUnit = '根'; r.tbdOff = '';
      if (o.part) { r.remark = `和刚架柱同一位置（${o.axis} 轴），截面不同（本图 ${r.spec?.text || ''}、刚架详图 ${o.frameSpec}）：按图分段，柱底到夹层梁顶 ${o.part}mm 按本图截面计；刚架详图这根柱扣掉这一段，只计以上 ${o.frameLen - o.part}mm，请核对`;
        const k = o.frameSpec + '|' + o.frameLen + '|' + o.part; cut.set(k, (cut.get(k) || 0) + r.n); continue; }
      r.remark = `和刚架柱同一位置（${o.axis} 轴），是同一根柱：按全高 ${o.frameLen}mm（刚架详图）计一根；截面冲突（本图 ${r.spec?.text || ''}、刚架详图 ${o.frameSpec}），图上没写哪个管全高，暂按重的 ${r.spec?.text || ''} 算（偏保守），刚架详图里的这 ${r.n} 根已扣掉，请核对`;
      const k = o.frameSpec + '|' + o.frameLen; cut.set(k, (cut.get(k) || 0) + r.n); }
    for (const [k, n0] of cut) { const [sp, L, part] = k.split('|'); let n = n0;
      const fr = S.rows.filter(r => r.inc && r.n > 0 && (r.spec?.text || '') === sp && Math.abs((r.len || 0) - +L) <= 300 && (/详图/.test(r.grp) || /刚架柱/.test(r.cat || '')) && !r.onFrame).sort((a, b) => b.n - a.n);
      for (const r of fr) { if (n <= 0) break; const d = Math.min(n, r.n); r.n -= d; n -= d;
        if (part) { const up = Object.assign({}, r, { key: r.key + '|上段' + part, n: d, len: +L - +part, inc: true, st: 'q', remark: `${d} 根所在位置夹层平面写的是别的截面：柱底到夹层梁顶 ${part}mm 按夹层平面的柱计，这里只计以上 ${+L - +part}mm（按图分段，请核对）` }); S.rows.push(up); }
        r.remark = (r.remark ? r.remark + '；' : '') + (part ? `其中 ${d} 根按图分段，见“上段”行` : `其中 ${d} 根所在位置楼层平面标的是别的柱编号、截面更重，已按那个编号全高计，这里扣掉`); if (r.n <= 0) { r.n = d; r.inc = false; r.st = 'dup'; } }
      if (n > 0) for (const r of S.rows) if (r.onFrame && !r.frameDup && r.onFrame.frameSpec === sp) r.remark += `（刚架详图里同截面同长度的柱只找到 ${n0 - n} 根可扣，少 ${n} 根，请核对）`; } }
  markDuplicates();
  // 推算出来的行（柱高按推算标高、分区/相邻推断、余同、双线、范围标注等）：计入总量，标“推算”，依据列在结果前面的“提醒”里
  // 轴线立面（柱间支撑布置图、墙面布置图）最上面一排系杆就在柱顶，屋面结构平面里沿这根轴线已经画了同编号的系杆：立面这一排是同一批，不重复计
  S._tieSusp = null; S._axMulG = null;
  { const isTie = r => /^XG/i.test(r.id) || /系杆/.test((r.tb?.name || '') + (r.catFix || ''));
    const roofTie = new Set(S.rows.filter(r => r.inc && r.n > 0 && isTie(r) && /屋面/.test(r.grp) && /平面|布置/.test(r.grp)).map(r => r.id));
    const elev = new Set(S.rows.filter(r => /轴/.test(r.grp) && /立面|支撑|墙面|墙梁/.test(r.grp) && !/平面/.test(r.grp)).map(r => r.grp));
    if (roofTie.size) for (const g of elev) {
      const rs = S.rows.filter(r => r.grp === g && r.inc && r.n > 0 && (r.pieces || []).length);
      const yOf = p => p.p0 && p.p1 && Math.abs(p.p1[1] - p.p0[1]) < 0.05 * Math.abs(p.p1[0] - p.p0[0]) ? (p.p0[1] + p.p1[1]) / 2 : null;
      const allY = rs.flatMap(r => r.pieces.map(yOf)).filter(y => y != null); if (!allY.length) continue;
      const tol = 500;
      // 顶排按“局部最高”判断：一张立面图可能分两段画（左半段、右半段上下错开），整张图的最高处只代表其中一段
      const hzP = rs.flatMap(r => r.pieces).filter(p => yOf(p) != null);
      const isTop = p => { const y = yOf(p); if (y == null) return false; const x0 = Math.min(p.p0[0], p.p1[0]), x1 = Math.max(p.p0[0], p.p1[0]);
        return !hzP.some(q => yOf(q) - y > tol && Math.min(q.p0[0], q.p1[0]) < x1 - 1 && Math.max(q.p0[0], q.p1[0]) > x0 + 1); };
      // 屋面平面里同编号系杆按“一条线”分组（同走向、同一垂直坐标）：立面顶排的根数、总跨度要和屋面某条线对得上（相差 20% 以内）才算同一批
      const roofLines = id => { const m = new Map(); for (const r of S.rows) { if (r.id !== id || !r.inc || !/屋面/.test(r.grp) || !/平面|布置/.test(r.grp)) continue;
          for (const p of r.pieces || []) { if (!p.p0 || !p.p1) continue; const h = Math.abs(p.p1[0] - p.p0[0]) >= Math.abs(p.p1[1] - p.p0[1]); const c = h ? (p.p0[1] + p.p1[1]) / 2 : (p.p0[0] + p.p1[0]) / 2, k = (h ? 'H' : 'V') + Math.round(c / 1000);
            const o = m.get(k) || m.set(k, { n: 0, lo: Infinity, hi: -Infinity }).get(k); o.n++; const a0 = h ? p.p0[0] : p.p0[1], a1 = h ? p.p1[0] : p.p1[1]; o.lo = Math.min(o.lo, a0, a1); o.hi = Math.max(o.hi, a0, a1); } }
        return [...m.values()]; };
      const kAx = (/^\s*([A-Z](?:\s*[\/、,，]\s*[A-Z])+)\s*轴/.exec(g) || [, 'A'])[1].split(/\s*[\/、,，]\s*/).length;
      for (const r of rs) { if (!isTie(r) || !roofTie.has(r.id)) continue;
        const topP = rs.filter(q => q.id === r.id).flatMap(q => q.pieces).filter(isTop);
        const tn = topP.length, tspan = tn ? Math.max(...topP.flatMap(p => [p.p0[0], p.p1[0]])) - Math.min(...topP.flatMap(p => [p.p0[0], p.p1[0]])) : 0;
        const okLines = roofLines(r.id).filter(o => Math.abs(o.n - tn) <= 0.2 * tn && Math.abs((o.hi - o.lo) - tspan) <= 0.2 * tspan).length;
        const k = r.pieces.filter(isTop).length; if (!k) continue;
        if (okLines < kAx) { if (!r.elevOwn) { if (!S._tieSusp) S._tieSusp = new Set(); S._tieSusp.add(`${g}：顶排 ${r.id}`); } continue; } // elevOwn：已查到屋面同编号系杆不在这根轴线上，根数又对不上，是另外一批，不再提示
        const k2 = Math.min(k, r.n); r.n -= k2; r.remark = (r.remark ? r.remark + '；' : '') + `其中 ${k2} 根在立面最上面一排（柱顶），屋面结构平面沿这根轴线已画了同编号系杆，不重复计`;
        if (r.n <= 0) { r.n = k2; r.inc = false; r.st = 'dup'; } } } }
  // 一张立面/支撑布置图写给几根轴线（图名“B/D轴柱间支撑布置图”：B 轴、D 轴各一榀，画一张）：这张图里的构件按轴线数×倍
  //   只认两边都是字母轴号的写法；“1/A轴”是附加轴（A 轴后第 1 根分轴），“20/21轴”可能指两轴之间的一跨，都不乘
  //   数字轴用顿号/逗号分开的（“14、19轴墙面檩条布置图”）也是几根轴线合用一张图，同样乘；数字轴用“/”的不乘
  { const AXN = g => { const m = /^\s*([A-Z](?:\s*[\/、,，]\s*[A-Z])+|\d{1,3}(?:\s*[、,，]\s*\d{1,3})+)\s*轴/.exec(g || ''); return m && /立面|支撑|布置|墙梁|墙面/.test(g) ? m[1].split(/\s*[\/、,，]\s*/).length : 1; };
    for (const r of S.rows) { const k = AXN(r.grp); if (k > 1 && r.n > 0 && !r.axMul) { r.n *= k; r.axMul = k; (S._axMulG || (S._axMulG = new Map())).set(r.grp, k); r.remark = (r.remark ? r.remark + '；' : '') + `图名“${r.grp}”写了 ${k} 根轴线，这张图代表 ${k} 处，根数×${k}`; } } }
  // 一张图代表几处（通用规则，见 takeoff-core viewMult）：上面几条专门的规则（立面图名写几根字母轴、平台图轴号圈并排、楼梯 LT5、LT6、刚架 n~m 轴）没乘过的，在这里乘
  S.multApplied = [];
  for (const V of S.R.viewMult || []) { if (/\d\s*[-~～]\s*\d+\s*轴/.test(V.title)) continue; let hit = 0;
    for (const r of S.rows) { if (r.grp !== V.title || !(r.n > 0) || r.axMul || r.platMul || r._m || r.viewMul || r.st === 'dup') continue; r.n *= V.k; r.viewMul = V.k; hit++;
      r.remark = (r.remark ? r.remark + '；' : '') + `${V.why}，这张图代表 ${V.axes} 共 ${V.k} 处，根数×${V.k}`; }
    if (hit) S.multApplied.push(`「${V.title}」按 ${V.k} 处计（${V.axes} 轴；${V.why}），${hit} 行`); }
  { const ST = { ok: '按图确定', q: '推算', x: '没量到长度', dup: '判为重复不计', info: '只作引用不计' }, fx = [];
    for (const r of S.rows) { const a = snap0.get(r); if (!a) continue; const ch = [];
      if (a.st !== r.st) ch.push(['状态', ST[a.st] || a.st, ST[r.st] || r.st]);
      if (!!a.inc !== !!r.inc && a.st === r.st) ch.push(['是否计入', a.inc ? '计入' : '不计', r.inc ? '计入' : '不计']);
      if (a.n !== r.n) ch.push(['数量', a.n, r.n]);
      if ((a.len || 0) !== (r.len || 0)) ch.push(['长度(mm)', a.len ?? '', r.len ?? '']);
      if ((a.spec || '') !== (r.specText || '')) ch.push(['规格', a.spec || '', r.specText || '']);
      if (a.cat && a.cat !== (r.cat || '')) ch.push(['类型', a.cat || '', r.cat || '']);
      if (ch.length) fx.push({ r, ch }); }
    S.autoFix = fx; }
  for (const r of S.rows) if (r.st === 'q') { r.pend = true; if (!rules().incQ) r.inc = false; }
  for (const r of S.rows) { const o = S.over.get(r.key); if (o) { Object.assign(r, o); if (o.specText !== undefined) r.spec = parseSpec(o.specText); } }
  S.rows.sort((a, b) => a.grp.localeCompare(b.grp, 'zh') || (a.id === '未注明') - (b.id === '未注明') || a.id.localeCompare(b.id, 'en', { numeric: true }) || (b.len || 0) - (a.len || 0));
  renderTable(); renderSide(); renderGroups();
}

// 重复视图：两个视图的（编号, 长度）组成几乎相同 → 后者默认不计
function markDuplicates() {
  const sig = new Map();
  for (const r of S.rows) { if (r.st === 'info' || r.id === '未注明' || r.wallRule) continue; const m = sig.get(r.grp) || sig.set(r.grp, new Map()).get(r.grp); const k = r.id + '|' + Math.round((r.len || 0) / 100); m.set(k, (m.get(k) || 0) + r.n); }
  const gs = [...sig.keys()].sort((a, b) => a.localeCompare(b, 'zh')); S.dups = [];
  const tot = m => [...m.values()].reduce((a, b) => a + b, 0);
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const ax = g => (g.match(/^(.+?)轴/) || [])[1]; if (ax(gs[i]) && ax(gs[j]) && ax(gs[i]) !== ax(gs[j])) continue; // 不同轴线位置的图（如 2轴、3轴钢架）是不同构件
    // 两张图圆圈里的轴号基本不同（如 7~8 轴和 29~30 轴各一个同样的平台）：是两处构件，不是重复图
    // 图名里的构件编号不同（“LT3 二层平面图”和“LT4 二层平面图”）：是两部不同的楼梯/构件，画法一样也不是重复图
    { const idsOf = g => (g.match(/[A-Z]{1,4}[-－]?\d+[a-z]?/g) || []).map(x => x.replace(/[-－]/g, '')); const A1 = idsOf(gs[i]), B1 = idsOf(gs[j]);
      if (A1.length && B1.length && !A1.some(x => B1.includes(x))) continue; }
    //   数字轴、字母轴分开比：任一种两张图都有、却基本不重合，就是不同位置
    const va = g => (S.R && S.R.viewAxes && S.R.viewAxes[g]) || [];
    const apart = (A0, B0) => A0.length >= 1 && B0.length >= 1 && A0.filter(x => B0.includes(x)).length < 0.5 * Math.min(A0.length, B0.length);
    { const isL = x => /[A-Z]/i.test(x), A0 = va(gs[i]), B0 = va(gs[j]);
      if (A0.length >= 2 && B0.length >= 2 && (apart(A0.filter(x => !isL(x)), B0.filter(x => !isL(x))) || apart(A0.filter(isL), B0.filter(isL)))) continue;
      // 字母轴号只有一张图读到（另一张的轴号没画圆圈）：把没圆圈的字母轴号也算上再比（如楼梯间“一”在 1/D 轴、“二”在 2/A 轴）
      const vl = g => (S.R && S.R.viewAxesLoose && S.R.viewAxesLoose[g]) || [];
      const AL = [...new Set([...A0, ...vl(gs[i])])].filter(isL), BL = [...new Set([...B0, ...vl(gs[j])])].filter(isL);
      if ((!A0.some(isL) || !B0.some(isL)) && apart(AL, BL)) continue; }
    const A = sig.get(gs[i]), B = sig.get(gs[j]); const ta = tot(A), tb = tot(B); if (ta < 4 || tb < 4 || A.size < 3 || B.size < 3) continue;
    let common = 0; for (const [k, v] of A) common += Math.min(v, B.get(k) || 0);
    if (common / Math.max(ta, tb) >= 0.85 && !S.dups.some(d => d.b === gs[j])) S.dups.push({ a: gs[i], b: gs[j], sim: common / Math.max(ta, tb) });
  }
  for (const d of S.dups) for (const r of S.rows) if (r.grp === d.b) { r.inc = false; r.st = 'dup'; r.remark = `与「${d.a}」内容重复（相似度 ${(d.sim * 100).toFixed(0)}%），默认不计`; }
  // 立面/剖面里的梁，和平面图里同编号的梁是同一批构件：按平面图计，立面不再重复计
  const isPlan = g => /平面|布置图/.test(g) && !/立面|剖面|详图|大样|示意/.test(g);
  const isElev = g => (/立面|剖面/.test(g) && !/墙面檩条|檩条布置/.test(g)) || (/(钢架|刚架|框架).*(详图|图)/.test(g) && !/平面/.test(g)); // “刚架及屋面支撑结构平面布置图”是平面图
  const planIds = new Map(); for (const r of S.rows.filter(r => r.inc && r.id !== '未注明' && isPlan(r.grp))) { const k = r.id + '|' + (r.spec?.text || ''); (planIds.get(k) || planIds.set(k, []).get(k)).push(r.len || 0); }
  // 同编号同规格、且长度在平面图里也有（差 10% 以内）才算重复；剖面里的长斜梁（如楼梯斜梁）与平面里的短梁不是同一根
  const sameLen0 = (k, L) => (planIds.get(k) || []).some(x => Math.abs(x - L) <= Math.max(300, 0.1 * L));
  const sameLen = (k, L, g) => !/楼梯|梯/.test(g) && sameLen0(k, L); // 楼梯构件不自动去重
  // 立面中间高度的构件：同编号只出现在屋面图里（没在楼层平面里出现）时，说明平面图里看不到它，要单独计
  const floorIds = new Set(S.rows.filter(r => r.inc && isPlan(r.grp) && !/屋面|屋顶/.test(r.grp)).map(r => r.id));
  S.elevDup = 0;
  for (const r of S.rows) if (r.inc && r.id !== '未注明' && !/（无编号）$/.test(r.id) && !/^S\|/.test(r.key || '') && isElev(r.grp) && !r.elevOwn && !(r.elevLow && !floorIds.has(r.id)) && sameLen(r.id + '|' + (r.spec?.text || ''), r.len || 0, r.grp) && !/柱/.test(r.cat || '')) { r.inc = false; r.st = 'dup'; r.remark = '立面图/钢架详图中的同编号同规格构件，已在平面图中计入，不重复计'; S.elevDup += r.n; }
}

// ---------- 节点小件规则 ----------
function rules() {
  const [bd, bl, bn] = $('bolt').value.split('/').map(Number); const [bpe, bpt] = $('bp').value.split('/').map(Number);
  return { sdS: +$('sdS').value || 200, sdR: +$('sdR').value || 0, conn: $('conn').value === '1', base: $('base').value === '1', bd: bd || 24, bl: bl || 830, bn: bn || 4, bpe: bpe ?? 120, bpt: bpt || 20, pa: ($('pa')?.value || '20/15/15/3/15/40').split('/').map(Number), gut: ($('gut')?.value || '4/600').split('/').map(Number), da: ($('da')?.value || '8/2/200/16/100').split('/').map(Number), incQ: true }; // 推算项一律计入总量：出结果给含全部项的总量，不让用户勾选；有疑问的项在结果前面的“提醒”里列出
}
const plate = (name, cat, L, W, t, q) => ({ name, cat, L, W, t, q, kg: t * W * L * RHO / 1e9, m2: 2 * W * L / 1e6 });
// 图上识别出了撑杆（套管）行：拉条附件比例按 1/10 计（结果按 S.rows 缓存）
let _strutK = null, _strutV = false;
const strutRows = () => { const k = S.rows; if (_strutK !== k) { _strutK = k; _strutV = S.rows.some(x => /撑杆|套管/.test(x.cat || x.catFix || '') && (x.inc || x.pend) && (x.n || 0) > 0 && x.spec); } return _strutV; };
// 栓钉直径、间距、排数：页面上改过的（不是默认 200 / 2 排）以页面为准，否则用图上读到的，再否则用默认（M19、@200、2 排）
const studRule = (P = rules()) => { const g = S.R?.stud || {}, uiS = P.sdS !== 200, uiR = P.sdR !== 2;
  return { d: g.d || 19, byId: g.byId || {}, dFrom: g.d ? 'drawing' : 'default', s: uiS ? P.sdS : (g.s || P.sdS), rows: uiR ? P.sdR : (g.rows || P.sdR), byWidth: !uiR && !g.rows && !!g.byWidth, src: g.src || [] }; };
// 图名下写了楼板厚度/组合楼板等说明的平面：梁上有混凝土楼板，算栓钉
const slabSet = () => { if (S._slabR !== S.R) { S._slabR = S.R; S._slab = new Set((S.R?.slabViews || []).map(v => v.bldg ? `${v.text}（${v.bldg}）` : v.text)); } return S._slab; };
// 吊车柱重量合计、已单列的吊车牛腿重量（给吊车柱比例扣重复用）
// 柱脚板件已按详图逐块算了的：从柱节点板比例（门式刚架柱 20%、吊车柱 40%……这些比例按手算稿整根柱重反推，里面含柱脚）里扣掉，避免重复。
//   按柱脚个数扣：每个柱脚平均 F/Nb（F = 详图量出的柱脚板件合计，Nb = 柱脚个数），每行柱按自己的根数扣 根数×F/Nb，不超过这根柱自己的比例件；
//   合计扣得比 F 多时（有的柱不落地）按比例缩小。不再全项目按同一个百分比扣，避免吊车柱、普通柱之间互相挪重量
let _fcK = null, _fcV = null, _fcBusy = false;
function footCut() { if (_fcBusy) return null; const rows = S.rows || [];
  let sig = ''; for (const x of rows) if (x.footDet || isColId(x.id) || /柱/.test(x.cat || '')) sig += `${x.key}:${x.inc ? 1 : 0}:${x.n}:${x.len}:${x.spec?.wPerM || 0};`;
  const k = `${sig}|${$('pa')?.value || ''}|${$('conn')?.value || ''}`; if (_fcK === k) return _fcV;
  const fr = rows.filter(x => x.footDet && x.inc), F = fr.reduce((a, x) => a + (x.spec?.wPerM || 0) * (x.n || 0), 0);
  const Nb = [...new Map(fr.map(x => [x.footDet.id, x.n || 0])).values()].reduce((a, n) => a + n, 0); let v = null;
  if (F > 0 && Nb > 0) { _fcBusy = true; const nb0 = _ncBusy; _ncBusy = true; /* 柱脚按扣节点详图之前的比例件算（节点详图的扣减在柱脚之后） */ try { const P0 = rules(), avg = F / Nb, claim = new Map(); let P = 0, C = 0;
      for (const r of rows) { if (!r.inc || !(isColId(r.id) || /柱/.test(r.cat || ''))) continue; let kr = 0; for (const p of partsFor(r, P0)) if (p.ratio && p.cat === '柱节点板' && p.name === '连接板/加劲肋') kr += p.kg * (p.q || 1);
        if (kr > 0) { P += kr; const c = Math.min(kr, avg * (r.n || 1)); claim.set(r, c); C += c; } }
      const sc = C > F ? F / C : 1; v = { F, P, Nb, avg, C: Math.min(C, F), claim, sc }; } finally { _fcBusy = false; _ncBusy = nb0; } }
  _fcK = k; _fcV = v; return v; }
// 节点详图量出的端板等：按归属（钢梁 / 钢柱）从刚架梁、刚架柱的节点板比例里按同一比例扣，扣到 0 为止
let _ncK = null, _ncV = null, _ncBusy = false;
function nodeCut() { if (_ncBusy) return null; const rows = S.rows || [];
  let sig = ''; for (const x of rows) if (x.nodeDet || x.frame || isColId(x.id) || /柱/.test(x.cat || '')) sig += `${x.key}:${x.inc ? 1 : 0}:${x.n}:${x.len}:${x.spec?.wPerM || 0};`;
  const k = `${sig}|${$('pa')?.value || ''}|${$('conn')?.value || ''}`; if (_ncK === k) return _ncV;
  const nr = rows.filter(x => x.nodeDet && x.inc); let v = null;
  if (nr.length) { _ncBusy = true; try { const P0 = rules(), M = { 钢梁: 0, 钢柱: 0 }, P = { 钢梁: 0, 钢柱: 0 };
      for (const x of nr) M[x.nodeCat] += (x.spec?.wPerM || 0) * (x.n || 0);
      for (const r of rows) { if (!r.inc) continue; for (const p of partsFor(r, P0)) if (p.ratio && p.name === '连接板/加劲肋' && p.frameNode) P[p.frameNode] += p.kg * (p.q || 1); }
      v = { M, P, f: { 钢梁: P.钢梁 > 0 ? Math.min(1, M.钢梁 / P.钢梁) : 0, 钢柱: P.钢柱 > 0 ? Math.min(1, M.钢柱 / P.钢柱) : 0 } }; } finally { _ncBusy = false; } }
  _ncK = k; _ncV = v; return v; }
function avgCut(fc, r) { const c = fc.claim.get(r); return c != null ? c * fc.sc : Math.min(fc.avg * (r.n || 1), Infinity) * fc.sc; }
function craneShare() { const rows = (S.rows || []).filter(x => x.inc !== false);
  const W = rows.filter(x => x.craneCol && x.spec && x.spec.wPerM).reduce((a, x) => a + x.spec.wPerM * (x.len || 0) / 1000 * (x.n || 1), 0);
  const br = rows.filter(x => x.key === 'CRANE|bracket' && !x.tbdOff).reduce((a, x) => a + (x.spec?.wPerM || 0) * (x.len || 0) / 1000 * (x.n || 1), 0);
  return { W, br }; }
function partsFor(r, P = rules()) {
  const out = []; if (!r.spec || (!r.inc && !(r.pend && r.st === 'q'))) return out;
  const d = r.spec.dims, perPiece = [];
  const floorBeam = (/m梁|楼面|楼层|夹层|层梁/.test(r.grp) && !/屋面/.test(r.grp)) || slabSet().has(r.grp); // 写了楼板说明/板厚的平面（含混凝土屋面板的“重载屋面梁平面”）也算栓钉
  if (r.spec.kind === 'H' && !isColId(r.id) && r.st !== 'info') {
    if (floorBeam && P.sdR > 0 && r.len) { const sd = studRule(P), bi = sd.byId[r.id] || {}, ui = P.sdS !== 200 || P.sdR !== 2;
      // 节点选用表里这根梁那一行写的排数、间距优先（左侧规则改过就按规则）
      const rows = !ui && bi.rows ? bi.rows : sd.byWidth ? ((d.b || 0) > 200 ? 2 : 1) : sd.rows, sp = !ui && bi.s ? bi.s : sd.s, nm = `M${bi.d || sd.d}板栓钉`;
      out.push({ name: nm, cat: nm, count: Math.floor(r.len / sp) * rows * r.n, rows, sp, stud: true, rule: `ROUNDDOWN(L/${sp})×${rows}${bi.d ? '（按节点选用表里这根梁的剪力钉规格）' : sd.byWidth ? '（栓钉详图分一排/二排，翼缘宽大于200按两排）' : ''}` }); }
    if (P.conn && (r.colEnds || r.beamEnds)) {
      const hw = d.h - 2 * d.tf, nb = Math.max(2, Math.floor((hw - 60) / 80)), tp = Math.max(8, d.tw);
      const cL = (nb - 1) * 55 + 100, cW = 215;
      if (r.colEnds) { out.push(plate('连接板', '柱节点板', cL, cW, tp, r.colEnds)); out.push(plate('上下板', '柱节点板', Math.round(0.6 * d.h), Math.round(0.3 * d.b), d.tf, 4 * r.colEnds)); }
      out.push(plate('连接板', r.cat, cL, cW, tp, r.colEnds + r.beamEnds));
    }
  }
  // 圆管系杆两端：封口板（圆板，管径×6，管径>180 用 8 厚）+ 插入管端开槽的连接板（-8 ×（管径+50）× 200），每根两端
  if (P.conn && r.spec.kind === 'PIPE' && r.len >= 1500 && r.st !== 'info' && (/^X?XG|^YXG/i.test(r.id) || /系杆|撑杆/.test((r.cat || '') + (r.catFix || '') + (r.tb?.name || '')))) {
    const D = d.D || 0; if (D >= 60) { const n2 = 2 * r.n, tc = D > 180 ? 8 : 6;
      out.push({ name: '系杆封口板', cat: '系杆节点板', L: D, W: D, t: tc, q: n2, kg: Math.PI / 4 * D * D * tc * RHO / 1e9, m2: 2 * Math.PI / 4 * D * D / 1e6, rule: `每根两端各一块 Φ${D}×${tc}（图上没画系杆节点时的常用构造，推算）` });
      out.push(plate('系杆连接板', '系杆节点板', 200, D + 50, 8, n2)); } }
  if (r.colBase && P.base && r.spec) {
    const B = r.spec.kind === 'H' ? d.b : (d.b || d.D || 200), H = r.spec.kind === 'H' ? d.h : (d.h || d.b || 200), n = r.n;
    if (!S.anchorText) out.push({ name: `M${P.bd}地脚螺栓`, cat: `M${P.bd}地脚螺栓`, count: P.bn * n, kg: P.bl / 1000 * PI * (P.bd / 2000) ** 2 * RHO * P.bn * n, bolt: true, L: P.bl, d: P.bd, q: P.bn * n });
    // 柱脚详图已逐块量了板件的，这里不再按固定尺寸估底板、加劲板、垫板（锚栓照旧）
    const ftOn = S.rows.some(x => x.footDet && x.inc); if (!ftOn || !S.rows.some(x => x.washer && x.inc)) out.push(plate('垫板', '柱脚', 80, 80, 14, P.bn * n)); // 柱脚详图逐块量不含锚栓垫板：没单列垫板时照估
    if (!ftOn) {
      out.push(plate('底板', '柱脚', B + 2 * P.bpe, H + 2 * P.bpe, P.bpt, n));
      out.push(plate('加劲板', '柱脚', 120, 250, 16, 8 * n)); }
  }
  // 没有逐个节点规则的主构件：按深化清单经验比例估连接板、加劲肋、端板
  if (!r.colBase && r.st !== 'info' && r.len && /^(H|H2|CH|I|BOX|T)$/.test(r.spec.kind) && !out.some(p => !p.stud && !p.bolt)) {
    const isCol = isColId(r.id) || /柱/.test(r.cat || '');
    const isRafter = !isCol && (r.frame || /钢架|刚架/.test(r.grp + '|' + (r.cat || '') + '|' + (r.tb?.name || '')) || !!d.hs); // 刚架立面里的梁（图名只写 GJ12 这种编号、等截面的）也是刚架梁
    const isBox = r.spec.kind === 'BOX';
    const isFrame = /框架/.test((r.tb?.name || '') + (r.cat || ''));
    // 门式刚架柱：刚架立面/刚架详图里的柱（或类别写明刚架柱）；别的H柱（楼层柱、抗风柱、门柱……）用第 5 个比例，没填时同门式刚架柱
    const portal = isCol && (r.frame || /刚架|钢架/.test((r.grp || '') + (r.cat || '')));
    const pOther = P.pa.length > 4 && isFinite(P.pa[4]) ? P.pa[4] : P.pa[0];
    // 吊车梁的加劲肋、支座板单独按“吊车梁加劲肋等”比例算（见下面深化附加件），这里不再按普通 H 梁比例重复加
    const crane = /吊车梁/.test((r.cat || '') + (r.tb?.name || ''));
    // 吊车柱（刚架立面里柱身中段挂牛腿/旁边画了吊车梁截面）：用第 6 个比例；吊车牛腿已单独估了一行，这里按各吊车柱重量分摊扣掉，不重复
    const pCrane = P.pa.length > 5 && isFinite(P.pa[5]) ? P.pa[5] : null, craneC = isCol && r.craneCol && pCrane !== null;
    const pct = isCol ? (craneC ? pCrane : (isBox || isFrame) ? P.pa[1] : portal ? P.pa[0] : pOther) : isRafter ? P.pa[2] : crane ? 0 : (r.spec.kind === 'H' || r.spec.kind === 'H2') ? P.pa[3] : 0;
    if (pct > 0) { const c = calc(r); if (c.W > 0) { let kg = c.W * pct / 100, minus = 0;
      if (craneC) { const cr = craneShare(); if (cr.W > 0 && cr.br > 0) { minus = Math.min(kg, cr.br * c.W / cr.W); kg -= minus; } }
      let fcut = 0; const fc = isCol && !_fcBusy ? footCut() : null; if (fc && kg > 0) { fcut = Math.min(kg, avgCut(fc, r)); kg -= fcut; }
      const fnCat = isCol && portal ? '钢柱' : isRafter ? '钢梁' : null; let ncut = 0; const nc = fnCat && !_ncBusy ? nodeCut() : null; if (nc && nc.f[fnCat] > 0 && kg > 0) { ncut = kg * nc.f[fnCat]; kg -= ncut; }
      if (kg > 0) out.push({ name: '连接板/加劲肋', frameNode: fnCat, cat: isCol ? '柱节点板' : '梁节点板', L: null, W: null, t: null, q: 1, kg, m2: kg / 94.2 * 2, ratio: pct, rule: `${isCol ? (craneC ? '吊车柱' : isBox ? '箱形柱' : isFrame ? '框架柱' : portal ? '门式刚架柱' : 'H型柱') : isRafter ? '刚架梁' : 'H梁'}重量×${pct}%${minus > 0 ? `，扣掉已单列的吊车牛腿分摊 ${Math.round(minus)} kg` : ''}${fcut > 0 ? `，扣掉柱脚已按详图逐块算的部分 ${Math.round(fcut)} kg（柱脚详图量出 ${(fc.F / 1000).toFixed(1)} t、共 ${fc.Nb} 个柱脚，平均每个 ${Math.round(fc.avg)} kg，按这行 ${r.n} 根扣${fc.sc < 1 ? `，柱比柱脚多，按 ${Math.round(fc.sc * 100)}% 缩小` : ''}）` : ''}${ncut > 0 ? `，扣掉刚架节点详图已逐块算的端板等 ${Math.round(ncut)} kg（节点详图量出归${fnCat}的 ${(nc.M[fnCat] / 1000).toFixed(1)} t，占${fnCat}节点板比例估算 ${(nc.P[fnCat] / 1000).toFixed(1)} t 的 ${Math.round(nc.f[fnCat] * 100)}%）` : ''}` }); } }
  }
  // 深化阶段附加件（施工图上不画、深化清单里有）：按两份深化清单反推的比例估，只作推算待确认
  if (r.st !== 'info' && r.len && r.spec) {
    const c = calc(r), W = c.W; const cat = (r.cat || '') + (r.tb?.name || ''), [dCr, dPu, dSt, dTc, dTie] = P.da;
    const add = (pct, name, pc, why) => { if (pct > 0 && W > 0) { const kg = W * pct / 100; out.push({ name, cat: pc, L: null, W: null, t: null, q: 1, kg, m2: kg / 94.2 * 2, ratio: pct, rule: `${why}×${pct}%` }); } };
    if (/吊车梁/.test(cat)) add(dCr, '吊车梁加劲肋等', '吊车梁附件', '吊车梁重量');
    else if (/檩/.test(cat) && /^(C|Z)$/.test(r.spec.kind)) add(dPu, '檩托板/搭接加长等', '檩条附件', '檩条重量');
    // 经验比例按“单根拉条”标定；图上已写明“双层”（单重已×2）时只剩撑杆套管、折件，按 1/4 估
    // 双层：规格里写明（单重×2）或按图中“双层”说明把长度×2 的，都已经算了两道
    // 撑杆（套管）已在图上单独识别、单独列行时，拉条附件只剩端部折件、弯钩，按 1/10 估（深化清单核对：拉条+撑杆已与清单相当）
    else if (/拉条/.test(cat)) { const dbl = (r.spec.mult || 1) >= 2 || r.dbl, sep = strutRows();
      add((dbl ? dTie / 4 : dTie) / (sep ? 10 : 1), sep ? '拉条端部折件/弯钩（撑杆已单独列）' : '拉条分段/折件替换增加', '拉条附件', '拉条重量'); }
    if (S.R.stairId && r.id === S.R.stairId && r.inc && r.st !== 'dup' && r.st !== 'x') {
      // 原来的经验比例（梯梁重 × dSt%）包含平台板、踏步板、栏杆、连接件；花纹钢板已按楼梯平面/剖面单独算了的（同一侧室内/室外），
      //   从这笔比例里扣掉已单独算的板重和栏杆，只剩连接件；扣完不剩就不再加，避免重复
      const side = stairOut(r), sRows = S.rows.filter(q => q.inc && q.id === S.R.stairId && q.st !== 'dup' && q.st !== 'x' && stairOut(q) === side);
      const plates = S.rows.filter(q => q.inc && ((q.proposal && (/楼梯花纹钢板/.test(q.grp) || /钢梯踏步板/.test(q.id)) && (/室外/.test(q.cat || '') === side)) || (q.stairRail && (q.stairRail === 'o') === side)));
      if (!plates.length) add(dSt, '平台板/栏杆/梯段连接件', '室内钢梯', '梯梁重量');
      else if (dSt > 0 && W > 0) { const Wall = sRows.reduce((t, q) => t + calc(q).W, 0) || W, Kp = plates.reduce((t, q) => t + calc(q).W, 0), rest = Math.max(0, Wall * dSt / 100 - Kp) * W / Wall;
        if (rest > 0) out.push({ name: '梯段连接件（花纹板、栏杆已单独算）', cat: '室内钢梯', L: null, W: null, t: null, q: 1, kg: rest, m2: rest / 94.2 * 2, ratio: +(rest / W * 100).toFixed(1), rule: `梯梁重量×${dSt}% − 已单独算的花纹钢板和栏杆 ${Math.round(Kp)} kg，按梯梁重量分摊` }); } }
    if (S.R.weakRigid && (isColId(r.id) || /柱/.test(r.cat || '')) && /^(H|H2)$/.test(r.spec.kind) && !r.encased) add(dTc, '与夹层梁刚接的T形加强件', '柱节点板', 'H型柱重量');
  }
  return out;
}
const partsKg = ps => ps.reduce((s, p) => s + (p.stud ? 0 : (p.bolt ? p.kg : p.kg * p.q)), 0);
const partsM2 = ps => ps.reduce((s, p) => s + (p.stud || p.bolt ? 0 : p.m2 * p.q), 0);

// 屋面次檩截面：“次檩-1”= Q900 型内顶板上置用的 Z 形冷弯次檩（卷边10 + 上翼缘48 + 高50 + 下翼缘30，厚1.8），其他按规格文字解析
function spec2nd(txt) {
  if (/次檩\s*-?\s*1/.test(txt)) { const L = 10 + 48 + 50 + 30, t = 1.8; return { kind: 'SUM', dims: { parts: [] }, text: '次檩-1 Z50x48/30 卷边10 t=1.8', A: L * t, wPerM: L * t * 7.85e-3, sPerM: 2 * L / 1000 }; }
  return parseSpec(txt);
}
// Π 型折件规格：“Π50x30x15x1.5”= 宽50、腿高30、卷边15、厚1.5（展开宽 = 宽 + 2×腿高 + 2×卷边）；也可写“展开宽x厚”（如 170x1.5）
function piSpec(txt) {
  const s0 = (txt || '').trim().replace(/[×*X]/g, 'x').replace(/\s/g, ''); if (!s0) return null; const N = '(\\d+(?:\\.\\d+)?)';
  let m = s0.match(new RegExp(`^[Π∏П]?${N}x${N}x${N}x${N}$`));
  if (m) { const [b, h, c, t] = m.slice(1).map(Number), L = b + 2 * h + 2 * c; return { kind: 'SUM', dims: { parts: [] }, text: `Π${b}x${h}x${c}x${t}（展开${L}）`, A: L * t, wPerM: L * t * 7.85e-3, sPerM: 2 * L / 1000 }; }
  m = s0.match(new RegExp(`^[Π∏П-]?${N}x${N}$`));
  if (m) { const [L, t] = m.slice(1).map(Number); return { kind: 'SUM', dims: { parts: [] }, text: `Π折件 展开${L}x${t}`, A: L * t, wPerM: L * t * 7.85e-3, sPerM: 2 * L / 1000 }; }
  return parseSpec(txt);
}
// “面积”栏的口径（和手算稿一致，按汇总类型定）：
//   个数：地脚螺栓/锚栓、栓钉、埋件、连接件、车挡、锚栓垫板 —— 填件数；米数：栏杆 —— 填长度(m)；
//   板面积：花纹钢板、走道板、平台板、格栅板 —— 按铺板面积（长×宽，单面）；其余构件按展开面积（两面）
const AREA_UNIT_NAME = { cnt: '个', m: 'm', plate: 'm²（板面积）', m2: 'm²' };
const areaUnit = c => /地脚螺栓|锚栓|栓钉|埋件|预埋|连接件|车挡|垫板/.test(c || '') ? 'cnt' : /栏杆|扶手/.test(c || '') ? 'm' : /花纹钢板|花纹板|走道板|格栅板|平台板/.test(c || '') ? 'plate' : 'm2';
const isM2 = u => u === 'm2' || u === 'plate';
const calc = r => { const m = perM(r.spec); const tl = (r.n || 0) * (r.len || 0) / 1000; const u = areaUnit(sumCat(r));
  const A = u === 'cnt' ? (r.n || 0) : u === 'm' ? tl : u === 'plate' ? (r.spec?.plateW ? tl * r.spec.plateW : r.spec?.kind === 'PL' ? tl * r.spec.dims.w / 1000 : tl * m.s / 2) : tl * m.s;
  return { w: m.w, s: m.s, W: tl * m.w, A, u }; };

// ---------- 汇总分类（和手算稿“汇总”表同名） ----------
// 手算汇总表按构件类型分：钢柱 / 箱型柱 / T型柱 / 十字柱 / 女儿墙柱 / Q355B方管 / 钢梁 / 雨棚梁 / 屋面檩条 / Q355B屋面高频焊檩条 / 墙面檩条 / 折件 / 圆钢拉条 /
//   角钢 隅撑 / 圆钢 支撑 / 角钢 支撑 / 系杆 / 雨棚拉杆、系杆 / 室内钢梯 / 室外钢梯 / 埋件 / M27地脚螺栓-Q235B / M16板栓钉 …；节点板、加劲肋等小件并入所属构件。
//   清单“类别”一栏显示的就是这个名字（可直接改），内部规则用的细类（刚架柱、厚板钢梁…）只在悬停提示里显示
// ---------- 平米用钢量：和已算过、有手算稿（深化清单）的同类厂房比 ----------
// 库（steel-index.js）里只放有手算稿的项目，用手算总重当标准，不拿网站自己算的结果当标准（避免漏算的项目把标准拉低、越比越“合理”）。
// 面积：占地（各平面图主轴线两向跨度相乘，每栋取最大一张）+ 楼层（写了楼层标高/二层/夹层的梁平面，按楼层和轴线范围去重）。
const craneBand = t => !t ? '无吊车' : t <= 10 ? '吊车 10t 及以下' : t <= 25 ? '吊车 16~25t' : '吊车 32t 以上';
const isMulti = e => (e.floorArea || 0) > 0.3 * e.area;
function bench(W, fp) {
  if (!fp || !(fp.area > 0) || !(W > 0)) return null;
  const me = { area: fp.area, floorArea: fp.floorArea || 0, craneT: fp.craneT || 0 }, A = me.area + me.floorArea, k = W / A, kf = W / me.area;
  // 同一个项目（库里已有）不拿自己比：占地面积差 1% 以内、吊车吨位一样、网站当时算的总重也差 1% 以内的算同一个（柱网一样的兄弟厂房总重总会差一点）
  const lib = STEEL_INDEX.filter(e => e.handT > 0 && e.area > 0 && !(Math.abs(e.area - me.area) <= 0.01 * me.area && (e.craneT || 0) === me.craneT && Math.abs(e.ourT * 1000 - W) <= 0.01 * W));
  let peers = lib.filter(e => craneBand(e.craneT) === craneBand(me.craneT) && isMulti(e) === isMulti(me)), how = `${craneBand(me.craneT)}、${isMulti(me) ? '多层或大夹层' : '单层（含小夹层）'}`;
  if (peers.length < 2) { peers = lib.filter(e => (e.craneT > 0) === (me.craneT > 0)); how = (me.craneT > 0 ? '有吊车' : '无吊车') + '，同档样本不足 2 个，放宽到这一大类'; }
  const kgOf = e => e.handT * 1000 / (e.area + (e.floorArea || 0));
  const v = peers.map(kgOf).sort((a, b) => a - b); if (!v.length) return { k, kf, A, me, fp, n: 0, how };
  const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2, dev = k / med - 1, ad = Math.abs(dev);
  const lv = ad <= 0.1 ? 'ok' : ad <= 0.2 ? 'mid' : 'bad';
  const why = dev < 0 ? ['可能漏算：平台花纹板、楼梯、夹层、雨篷、吊车走道板等图上不编号的构件', '节点板/加劲肋按比例估得偏少', '面积量大了（轴网取到了总图或别的单体）']
    : ['可能重复：同一批构件在立面图和平面图各算一遍、同一张图画了两遍', '面积量小了（只量到了一栋或一部分）', '确实更重：吊车吨位大、跨度大、重载屋面或设备平台多'];
  return { k, kf, A, me, fp, n: v.length, how, med, lo: v[0], hi: v[v.length - 1], dev, lv, why, peers: peers.map(e => `${e.name} ${kgOf(e).toFixed(0)}`) };
}
function benchText(b) {
  if (!b) return '';
  const a = `本项目约 ${fmt(b.k, 1)} kg/m²（总重 ÷ 面积 ${fmt(b.A, 0)} m²：占地 ${fmt(b.me.area, 0)} m²${b.me.floorArea ? ` + 楼层 ${fmt(b.me.floorArea, 0)} m²` : ''}；只按占地算 ${fmt(b.kf, 1)} kg/m²${b.me.craneT ? `；吊车最大 ${b.me.craneT} t` : ''}）`;
  if (!b.n) return a + '。库里还没有同类有手算稿的项目可比。';
  const tag = b.lv === 'ok' ? '在正常范围' : b.lv === 'mid' ? '偏离 10%~20%，请核对' : '偏离超过 20%，明显异常，请重点核对';
  return a + `；同类（${b.how}）${b.n} 个有手算稿的项目中位数 ${fmt(b.med, 1)} kg/m²（${fmt(b.lo, 0)}~${fmt(b.hi, 0)}：${b.peers.join('、')}），本项目${b.dev >= 0 ? '高' : '低'} ${fmt(Math.abs(b.dev) * 100, 0)}%，${tag}` + (b.lv === 'ok' ? '。' : `。最可能的原因：${b.why.join('；')}。`);
}
function renderBench() {
  const el = $('bench'); if (!el) return; const b = S.bench; if (!b) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false; el.className = 'benchbox ' + (b.lv || 'ok');
  el.innerHTML = `<b>平米用钢量${b.lv === 'bad' ? ' ⚠ 明显异常' : b.lv === 'mid' ? ' · 请核对' : ''}：</b>${esc(benchText(b))}<br><span style="color:#666;font-size:12px">对比库只收有手算稿（深化清单）的项目、用手算总重；面积是网站从轴网自动量的，口径不同时偏差会大一些。</span>`;
}

const SUM_ORDER = ['钢柱', '箱型柱', 'T型柱', '十字柱', '女儿墙柱', '方管', '钢梁', '吊车梁', '雨棚柱', '雨棚梁', '雨棚檩条', '雨棚拉杆、系杆', '屋面檩条', '高频焊檩条', '屋面次檩', '墙面檩条', '折件', '圆钢拉条', '套管', '隅撑', '圆钢 支撑', '圆管 支撑', '角钢 支撑', '槽钢 支撑', '系杆', '钢板天沟', '室内钢梯', '室外钢梯', '花纹钢板', '平台', '吊车走道板', '走道板栏杆', '平台栏杆', '车挡', '埋件', '地脚螺栓', '锚栓垫板', '栓钉'];
const sumRank = c => { const i = SUM_ORDER.findIndex(k => (c || '').includes(k)); return i < 0 ? 999 : i; };
const isCountCat = c => /地脚螺栓|栓钉|锚栓/.test(c || '');
const gradeOf = r => ((((r.mat || '') + ' ' + (r.tb?.mat || '') + ' ' + (r.specText || '')).match(/Q\d{3}[A-E]?/i) || [''])[0]).toUpperCase();
// 钢梯：图名是楼梯/钢梯/LT1… 的视图；剖面、节点图里一半以上的编号是这些视图里的梯构件（TL、TZ…）的，也算钢梯视图
let _stairK = null, _stairV = null;
const stairViews = () => { if (_stairK === S.rows) return _stairV; _stairK = S.rows;
  const isSt = g => /楼梯|钢梯|梯段|爬梯|^\s*LT\d/.test(g || ''), real = r => r.id && r.id !== '未注明' && !/（/.test(r.id);
  const ids = new Set(S.rows.filter(r => isSt(r.grp) && real(r)).map(r => r.id)); if (S.R?.stairId) ids.add(S.R.stairId);
  const V = new Set(S.rows.filter(r => isSt(r.grp)).map(r => r.grp)), by = new Map();
  for (const r of S.rows) if (real(r) && /剖面|详图|节点|大样/.test(r.grp || '') && !V.has(r.grp)) { const e = by.get(r.grp) || by.set(r.grp, { n: 0, s: 0 }).get(r.grp); e.n++; if (ids.has(r.id)) e.s++; }
  for (const [g, e] of by) if (e.s > 0 && e.s >= 0.5 * e.n) V.add(g);
  // 剖切号画在楼梯平面图里的剖面（“F-F剖面图”的两个“F”在室外钢梯平面上）：也是楼梯
  for (const [g, ps] of Object.entries(S.R?.secParent || {})) if (ps.some(isSt)) V.add(g);
  return (_stairV = V); };
const isStair = r => stairViews().has(r.grp) || /梯/.test((r.tb?.name || '') + (r.catFix || ''));
// 室外钢梯：图名写了“室外”，或这张剖面是从室外钢梯平面里剖出来的
const stairOut = r => { if (/室外/.test((r.grp || '') + (r.tb?.name || '') + (r.catFix || ''))) return true;
  const ps = (S.R?.secParent?.[r.grp] || []).filter(v => /楼梯|钢梯|梯段|爬梯|^\s*LT\d/.test(v)); return ps.length > 0 && ps.every(v => /室外/.test(v)); };
function sumCat(r) {
  if (r.sumFix) return r.sumFix;
  const sp = r.spec, k = sp?.kind || '', d = sp?.dims || {}, id = r.id || '', g = r.grp || '';
  const nm = [r.cat, r.catFix, r.tb?.name].filter(Boolean).join('|'), q = gradeOf(r);
  if (r.anchor) return `M${(id.match(/M(\d+)/) || [])[1] || ''}地脚螺栓${r.anchorMat ? '-' + r.anchorMat : ''}`;
  if (/埋件|预埋/.test(nm + id)) return '埋件';
  if (/花纹钢板|格栅板/.test(nm)) return (isStair(r) ? (stairOut(r) ? '室外钢梯' : '室内钢梯') + '-' : '') + '花纹钢板';
  if (isStair(r)) return stairOut(r) ? '室外钢梯' : '室内钢梯';
  const cc = (r.cat || '') + (r.catFix || ''), col = (isColId(id) || /柱/.test(cc)) && !/支撑|拉条|系杆|撑杆|隅撑/.test(cc); // “柱间支撑”不是柱
  if (/女儿墙/.test(nm + g) && col) return '女儿墙柱';
  if (/雨棚|雨蓬|雨篷/.test(g + nm)) { if (k === 'ROD' || k === 'PIPE' || /拉杆|系杆|撑杆|拉条/.test(nm)) return '雨棚拉杆、系杆'; if (/檩/.test(nm)) return '雨棚檩条'; return col ? '雨棚柱' : '雨棚梁'; }
  if (r.tcol === 'T') return 'T型柱'; if (r.tcol === 'X' || k === 'CROSS') return '十字柱';
  if (k === 'BOX') { if ((d.t || 0) >= 8 || /箱型|箱形/.test(nm + (r.specText || ''))) return col ? '箱型柱' : '钢梁'; return (q || 'Q355B') + '方管'; } // 焊接箱形 / 冷弯方矩管（门框、墙架等）
  if (col) return '钢柱';
  if (/隅撑/.test(nm)) return k === 'L' ? '角钢 隅撑' : '隅撑';
  if (/套管/.test(nm)) return '套管';
  if (/竖向次檩|Π/.test(id + nm)) return '折件';
  if (/拉条/.test(nm) && !/撑杆/.test(nm)) return k === 'ROD' ? '圆钢拉条' : '折件';
  if (/撑杆/.test(nm)) { if (k === 'PIPE' || k === 'ROD') return '系杆'; if (k === 'L' || k === 'PL') return '折件'; return /墙|立面/.test(g + nm) && !/屋面/.test(g + nm) ? '墙面檩条' : '屋面檩条'; }
  if (/系杆/.test(nm) || /^XG/.test(id)) return '系杆';
  const k2 = k === 'SUM' && sp?.lattice ? (d.parts?.[0]?.kind || k) : k; // 格构式支撑（双肢+缀条）按肢件归类
  if (/支撑/.test(nm) && !/支撑梁/.test(nm)) { const k = k2; return k === 'ROD' ? '圆钢 支撑' : k === 'PIPE' ? '圆管 支撑' : k === 'L' ? '角钢 支撑' : k === 'CH' ? '槽钢 支撑' : '钢梁'; }
  if (/次檩/.test(nm) && /屋面/.test(nm + g)) return '屋面次檩';
  if (/檩/.test(nm)) { const wall = /墙/.test(nm) || (/立面/.test(g) && !/屋面/.test(nm));
    if (k === 'H' || k === 'H2' || k === 'BU') return (q || 'Q355B') + (wall ? '墙面' : '屋面') + '高频焊檩条';
    return (wall ? '墙面檩条' : '屋面檩条') + (/双拼/.test(nm + (r.specText || '')) || (sp?.mult || 1) > 1 ? '（双拼）' : ''); }
  if (/天沟/.test(nm)) return '钢板天沟';
  if (/吊车梁/.test(nm)) return '吊车梁';
  if (/车挡/.test(nm)) return '车挡';
  if (/门|窗/.test(nm) && (k === 'C' || k === 'Z' || k === 'CH')) return '墙面檩条';
  if (/梁/.test(nm) || /^(H|H2|BU|I|CH)$/.test(k)) return '钢梁';
  if (k === 'L') return '角钢'; if (k === 'ROD') return '圆钢'; if (k === 'PIPE') return '圆管';
  return r.cat || '其他';
}
const partCat = (p, r) => p.stud ? p.cat : p.bolt ? `${p.cat}-Q235B` : sumCat(r); // 节点板、加劲肋并入所属构件；栓钉、柱脚锚栓单列


function renderTable() {
  let html = '', g = null; const P = rules();
  const sub = {};
  for (const r of S.rows) { if (!r.inc) continue; const c = calc(r), ps = partsFor(r, P); const t = sub[r.grp] || (sub[r.grp] = { W: 0, A: 0 }); if (!isNaN(c.W)) { t.W += c.W + partsKg(ps); t.A += (isM2(c.u) ? c.A : 0) + partsM2(ps); } }
  S.rows.forEach((r, i) => {
    if (r.grp !== g) { g = r.grp; const t = sub[g] || { W: 0, A: 0 }; html += `<tr class="grp"><td colspan="7">${esc(g)}</td><td class="n">${fmt(t.W)}</td><td></td><td class="n">${fmt(t.A, 2)}</td><td colspan="2" class="note">含节点小件</td></tr>`; }
    const c = calc(r), ps = partsFor(r, P), pk = partsKg(ps), studs = ps.filter(p => p.stud).reduce((s, p) => s + p.count, 0);
    const st = !r.spec ? '<span class="tag x">缺规格</span>' : (!r.inc && r.st !== 'dup' && r.st !== 'x' && r.st !== 'info' ? '<span class="tag x">未计入</span>' : { ok: '<span class="tag ok">已识别</span>', q: '<span class="tag q">推算（已计入）</span>', x: '<span class="tag x">没量到长度（未计）</span>', dup: '<span class="tag x">重复（不计）</span>', info: '<span class="tag">柱脚</span>' }[r.st]);
    html += `<tr data-i="${i}" class="${r.inc ? '' : 'off'} ${S.selKey === r.key ? 'sel' : ''}" title="${esc(r.remark)}">
      <td>${esc(r.id)}</td>
      <td><input type="text" class="cat" data-f="sumFix" value="${esc(sumCat(r))}" title="细类：${esc(r.cat || '')}"></td>
      <td><input type="text" class="spec" data-f="specText" value="${esc(r.specText)}"></td>
      <td>${esc(r.mat)}</td>
      <td><input type="number" class="qty" data-f="n" value="${r.n}" min="0"></td>
      <td><input type="number" class="len" data-f="len" value="${r.len ?? ''}" min="0" step="5"></td>
      <td class="n">${fmt(c.w, 2)}</td><td class="n">${r.st === 'info' ? '' : fmt(c.W)}</td><td class="n">${fmt(c.s, 3)}</td><td class="n">${r.st === 'info' ? '' : c.u === 'cnt' ? (r.n || 0).toLocaleString() + ' 个' : c.u === 'm' ? fmt(c.A, 1) + ' m' : fmt(c.A, 2)}</td>
      <td class="n" title="${esc(ps.map(p => p.name + (p.stud ? ' ' + p.count + '个' : ' ×' + p.q)).join('，'))}">${pk ? fmt(pk) : ''}${studs ? `<br><span class="note">栓钉 ${studs}</span>` : ''}</td><td>${st}</td></tr>`;
  });
  $('tb').innerHTML = html || '<tr><td colspan="12" class="note">未识别到构件。请检查构件线图层后重新分析。</td></tr>';
}
$('tb').addEventListener('change', e => {
  const tr = e.target.closest('tr[data-i]'); if (!tr) return;
  const r = S.rows[+tr.dataset.i], f = e.target.dataset.f;
  const v = f === 'inc' ? e.target.checked : (f === 'n' || f === 'len') ? (e.target.value === '' ? null : +e.target.value) : e.target.value;
  r[f] = v; if (f === 'specText') r.spec = parseSpec(v);
  const o = S.over.get(r.key) || {}; o[f] = v;
  if (f === 'len' && v && r.st === 'x') { r.st = 'q'; r.inc = true; o.st = 'q'; o.inc = true; }
  S.over.set(r.key, o);
  renderTable(); renderSide();
});
$('tb').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-i]'); if (!tr || e.target.tagName === 'INPUT') return;
  const r = S.rows[+tr.dataset.i]; S.selKey = r.key; $('grpSel').value = r.grp; renderTable(); draw();
});

// ---------- 汇总、自检 ----------
// 构件类型检查模板（钢结构常见易漏项）：图上提到了却没算到的，必须提示
const TEMPLATE = [['钢柱', /柱/], ['钢梁', /梁/], ['屋面檩条', /屋面檩条|WLT\d|^LT\d/], ['墙面檩条/墙梁', /墙面檩条|墙梁|QL\d/], ['隅撑', /隅撑/], ['拉条', /拉条/], ['撑杆', /撑杆/],
  ['屋面水平支撑', /水平支撑/], ['柱间支撑', /柱间支撑/], ['系杆', /系杆/], ['锚栓', /锚栓|地脚螺栓/], ['栓钉', /栓钉/], ['柱脚底板/加劲板', /柱脚|底板/], ['梁柱连接板/加劲肋', /连接板|加劲/],
  ['牛腿', /牛腿/], ['楼梯/钢梯', /楼梯|钢梯|梯梁/], ['爬梯', /爬梯/], ['女儿墙柱', /女儿墙柱/], ['雨篷', /雨篷|雨棚/], ['吊车梁', /吊车梁/], ['车挡', /车挡/], ['檩托', /檩托/],
  ['折件', /折件/], ['预埋件', /预埋件|埋件/], ['钢平台', /检修平台|设备平台|钢平台/], ['门框/门柱/门梁', /门柱|门梁|门框/], ['封边/包边件', /包边|封边/]];
function templateCheck() {
  const P = rules(), txt = S.R.textList || [];
  const cnt = S.rows.filter(r => r.st !== 'dup' && r.st !== 'x' && (r.inc || r.pend)).flatMap(r => [r.cat || '', r.tb?.name || '', r.id || '', r.grp || '', ...partsFor(r, P).map(p => p.cat + p.name)]).join('|');
  return TEMPLATE.map(([name, re]) => { const seen = txt.filter(t => re.test(t)); const ok = re.test(cnt);
    const short = seen.filter(t => t.length <= 20 && !/[，,。；;]|或|以上|以下|应|时|必须|不得|需要|均/.test(t)); // 图名、构件名、标注一类的短文字；长句和折行的说明句子（带“或/以上/应…”）多是总说明
    return { name, seen: seen.length, sample: (short[0] || seen[0] || '').slice(0, 40), st: ok ? '✓ 已计入或待确认' : short.length ? '✗ 图上标注/图名中出现，但没有算到' : seen.length ? '! 只在说明文字中提到，请确认本工程是否有' : '— 图上未出现' }; });
}
// 修改批注里写了“删除YPL2”“取消 GL5”的编号：构件表里留着、图上已删掉，不算漏算
function deletedIds(R) { const out = new Set(); for (const t of R.textList || []) { if (/不删|取消删除|暂不|如果|若|恢复|保留/.test(t)) continue; // 否定、假设、恢复的说法不算
    const re = /(?:删除|取消|删去|去掉)\s*([A-Z]{1,5}-?\d{1,4}[a-zA-Z]?)(?![\dA-Za-z])|(?<![A-Za-z\d])([A-Z]{1,5}-?\d{1,4}[a-zA-Z]?)\s*(?:已)?(?:删除|取消)(?!.*(?:增加|改为))/g; let m; while ((m = re.exec(t))) out.add(m[1] || m[2]); } return out; }
// ---------- 完整性账本：每个编号、每个视图都要有去向 ----------
// 图纸全覆盖核对（规则见 coverage.js）：布局用 DWG 的块记录数每个布局里的图元
function coverage() {
  const P = rules(), wOf = r => { const c = calc(r); return isNaN(c.W) ? 0 : c.W + partsKg(partsFor(r, P)); };
  const gname = t => t ? (t.bldg ? `${t.text}（${t.bldg}）` : t.text) : '（未归属图名）';
  const layouts = []; try { const br = S.db?.tables?.BLOCK_RECORD?.entries || [], H = new Map(br.map(b => [String(b.handle), b])), cnt = new Map();
    for (const e of S.db?.entities || []) { const b = H.get(String(e.ownerBlockRecordSoftId)); if (b) cnt.set(b, (cnt.get(b) || 0) + 1); }
    const LO = new Map((S.db?.objects?.LAYOUT || []).map(l => [String(l.paperSpaceTableId), l.layoutName]));
    for (const b of br) { if (!/^\*(model|paper)_space/i.test(b.name || '')) continue; const model = /model/i.test(b.name); layouts.push({ name: LO.get(String(b.handle)) || (model ? 'Model' : b.name), model, n: cnt.get(b) || 0 }); } } catch (e) { }
  return drawingCoverage(S.R, S.rows, wOf, { parseSpec, isIdText, gname, layouts });
}
function ledger() {
  const R = S.R, P = rules(), wOf = r => { const c = calc(r); return isNaN(c.W) ? 0 : c.W + partsKg(partsFor(r, P)); };
  const ids = new Map();
  const get = id => ids.get(id) || ids.set(id, { id, inc: 0, incW: 0, pend: 0, pendW: 0, dup: 0, need: 0, info: 0, views: new Set(), why: [] }).get(id);
  for (const r of S.rows) { if (r.id === '未注明' || r.anchor || r.proposal || r.encased) continue; const e = get(r.id); e.views.add(r.grp);
    if (r.st === 'dup') { e.dup += r.n; e.why.push(`${r.grp}：${r.remark}`); }
    else if (r.st === 'x') e.need += r.n; else if (r.st === 'info') e.info += r.n;
    else if (r.inc) { e.inc += r.n; e.incW += wOf(r); } else if (r.pend) { e.pend += r.n; e.pendW += wOf(r); }
    // 图层定类型的无编号线（拉条、撑杆、隅撑）借用了构件表里同类构件的规格：这个编号算“有去向”（只记件数，重量记在无编号行上，不重复）
    if (r.tbId && r.tbId !== r.id && r.st !== 'dup' && r.st !== 'x' && (r.inc || r.pend)) { const t = get(r.tbId); t.views.add(r.grp); if (r.inc) t.inc += r.n; else t.pend += r.n; if (!t.why.length) t.why.push(`图上没逐根标编号，按图层画的无编号线推算（${r.id}）`); } }
  // 构件表里只写了截面形状字母（“L 35x35x1.5mm”被拆成编号 L）的不是构件编号，不参与“有没有算到”的核对
  for (const [k] of R.specMap) { if (/^(L|H|C|Z|T|I|U|PL|BH|HN|HW|HM|Φ|φ)$/i.test(k)) continue; get(k); }
  const delIds = deletedIds(R);
  const idRows = [...ids.values()].map(e => { const tb = R.specMap.get(e.id)?.[0];
    const st = e.inc ? '✓ 已计入' : e.pend ? '! 推算待确认' : e.need ? '✗ 找到编号但没量到长度' : e.dup ? '! 只在重复视图中出现' : e.info ? '! 只作柱脚/引用' : delIds.has(e.id) ? '! 修改批注写了删除' : '✗ 构件表里有、图上没算到';
    return { ...e, spec: tb?.spec?.text || '', name: tb?.name || '', st, n: R.labelCount[e.id] || 0 }; });
  const vs = new Map();
  for (const r of S.rows) { const v = vs.get(r.grp) || vs.set(r.grp, { grp: r.grp, incW: 0, pendW: 0, dup: 0, need: 0, unL: 0, lab: 0 }).get(r.grp);
    const L = (r.len || 0) * (r.n || 0); if (r.id === '未注明') v.unL += L; else v.lab += L;
    if (r.st === 'dup') v.dup += r.n; else if (r.st === 'x') v.need += r.n; else if (r.inc) v.incW += wOf(r); else if (r.pend) v.pendW += wOf(r); }
  const viewRows = [...vs.values()].map(v => ({ ...v, st: v.incW + v.pendW > 0 ? (v.need ? '! 有编号没量到长度' : v.unL > 0.2 * (v.unL + v.lab) ? '! 无编号线偏多' : '✓') : v.dup ? '! 整个视图判为重复' : v.need ? '✗ 有编号但都没量到' : '! 没有计入任何构件（详图/说明类视图可忽略）' }));
  const bad = idRows.filter(e => e.st.startsWith('✗'));
  const tpl = templateCheck();
  return { idRows, viewRows, bad, tpl, tplBad: tpl.filter(t => t.st.startsWith('✗')) };
}
// 图中提到的构件，清单里有没有对应的行：名称前两个字对上即可；“折件/拉条连接件”是拉条端部的连接件，图上的拉条已按拉条计入时随“拉条附件”估算
function mentionCovered(m, propOnly) {
  const key = m.name.split('/')[0].slice(0, 2);
  if (S.rows.some(r => (propOnly ? r.proposal : (r.inc || r.proposal)) && ((r.cat || '') + (r.id || '')).includes(key))) return true;
  return /拉条/.test(m.name) && S.rows.some(r => (r.inc || r.pend) && !r.proposal && /拉条/.test(r.cat || r.catFix || '') && (r.len || 0) > 0);
}
function selfCheck() {
  const R = S.R, out = []; // [级别, 文字]
  // 柱脚详图逐块量：量出来的、量不全的、整张没量出来的（后两种柱脚仍留在柱节点板比例里）
  { const fr = S.rows.filter(r => r.footDet && r.inc), fc = footCut(), bad = (R.baseFeet || []).filter(f => f.bases && !(f.kg > 0 || f.kgQ > 0)), part = fr.filter(r => !r.footEst && r.footDet.miss.length);
    const W = q => fr.filter(r => !!r.footEst === q).reduce((a, r) => a + r.spec.wPerM * r.n, 0), nFeet = new Set(fr.map(r => r.footDet.id)).size;
    if (fr.length) out.push(['mid', `柱脚板件按柱脚详图逐块量了 ${nFeet} 种：按图 ${(W(false) / 1000).toFixed(1)} t${W(true) > 0 ? `，另有推算 ${(W(true) / 1000).toFixed(1)} t（板高按立面统一高度、同厚度另一处标注等，单独成行、标“推算”）` : ''}；柱节点板比例里按柱脚个数扣掉这部分${fc ? `（每个柱脚平均 ${Math.round(fc.avg)} kg，共扣 ${(fc.C / 1000).toFixed(1)} t）` : ''}。请抽查几张柱脚详图核对板厚、加劲板高度。`]);
    if (fc && fc.F > fc.C + 1) out.push(['bad', `柱脚详图量出的板件 ${(fc.F / 1000).toFixed(1)} t 比能扣的柱节点板比例 ${(fc.C / 1000).toFixed(1)} t 多：有的柱比例件已全扣，牛腿、梁柱节点板等可能没算进去，请核对柱脚详图读数或柱节点板比例。`]);
    if (part.length) out.push(['mid', `这些柱脚详图有板件没量出来、没算：${part.map(r => `${r.footDet.id}（${r.footDet.miss.join('；')}）`).join('；')}。`]);
    { const nt = [...new Map(fr.filter(r => !r.footEst && r.footDet.notes.length).map(r => [r.footDet.id, r.footDet])).values()]; if (nt.length) out.push(['mid', `柱脚详图里有要核对的地方：${nt.slice(0, 12).map(f => `${f.id}（${f.notes.join('；')}）`).join('；')}${nt.length > 12 ? ` 等 ${nt.length} 个` : ''}。`]); }
    if (bad.length) out.push(['mid', `这些柱脚详图没量出来，柱脚仍含在柱节点板比例里：${bad.map(f => `${f.id}（${f.miss.join('；')}）`).join('；')}。`]); }
  { const nr = S.rows.filter(r => r.nodeDet && r.inc), nc = nodeCut(), FN = R.frameNodes || { nodes: [], miss: [], notes: [] };
    const W = q => nr.filter(r => !!r.nodeEst === q).reduce((a, r) => a + r.spec.wPerM * r.n, 0), nN = new Set(nr.map(r => r.nodeDet.n)).size;
    if (nr.length) out.push(['mid', `刚架梁柱节点按节点详图逐块量了 ${nN} 个节点：按图 ${(W(false) / 1000).toFixed(1)} t${W(true) > 0 ? `，另有推算 ${(W(true) / 1000).toFixed(1)} t（加劲肋块数按常用构造等，单独成行）` : ''}；刚架梁、刚架柱的节点板比例里扣掉了这部分${nc ? `（梁扣 ${Math.round(nc.f.钢梁 * 100)}%、柱扣 ${Math.round(nc.f.钢柱 * 100)}%）` : ''}。个数按刚架立面里的节点索引 × 榀数，请抽查。`]);
    if (nc && (nc.M.钢梁 > nc.P.钢梁 + 1 || nc.M.钢柱 > nc.P.钢柱 + 1)) out.push(['bad', `节点详图量出的板件比按比例估的节点板还多（梁 ${(nc.M.钢梁 / 1000).toFixed(1)}/${(nc.P.钢梁 / 1000).toFixed(1)} t、柱 ${(nc.M.钢柱 / 1000).toFixed(1)}/${(nc.P.钢柱 / 1000).toFixed(1)} t）：比例已全扣，请核对节点个数或比例。`]);
    const bad = FN.nodes.filter(n => n.uses && !(n.kg > 0 || n.kgQ > 0)); if (bad.length) out.push(['mid', `这些节点详图没量出来，仍按比例估：${bad.map(n => `节点${n.n}（${n.miss.join('；')}）`).join('；')}。`]);
    if (FN.notes.length || FN.miss.length) out.push(['mid', `节点详图：${[...FN.miss, ...FN.notes].join('；')}。`]); }
  // 构件表规格栏里说明和截面对不上（“2L100x6 双拼角钢圆钢”）：按截面算了，提醒核对
  { const seen = new Set(), list = []; for (const r of S.rows) { const t = r.inc && r.spec?.descConflict; if (!t || seen.has(t)) continue; seen.add(t); list.push(`${r.id}：${t}`); }
    if (list.length) out.push(['mid', `规格栏说明和截面不一致：${list.join('；')}，请核对构件表。`]); }
  // 一张图代表几处：乘了的列出来；图上写了“同/等同/对称/镜像/参见”但没变成乘数的，提醒核对（这类漏乘已经出过两次）
  { const ap = [...(S.multApplied || [])];
    for (const T of S.R.platPlate || []) if (T.mult > 1) ap.push(`「${T.title}」轴号圈里同时写了 ${T.multAx} 轴，按 ${T.mult} 处计`);
    for (const [g, k] of S._axMulG || []) ap.push(`「${g}」图名写了 ${k} 根轴线，按 ${k} 处计`);
    if (ap.length) out.push(['mid', `一张图代表几处，已按处数乘：${ap.join('；')}。请对照平面图核对处数。`]);
    const un = (S.R.equivNotes || []).filter(e => !e.used), seen = new Set(), list = [];
    for (const e of un) { const k = e.title + '|' + e.text; if (seen.has(k)) continue; seen.add(k); list.push(`${e.title ? '「' + e.title + '」' : '说明'}：“${e.text}”`); }
    if (list.length) out.push([list.some(t => t.startsWith('「')) ? 'bad' : 'mid', `图上有“同/等同/对称/镜像/参见”这类说法，网站没把它变成乘数（可能已在别的图单独算了，也可能漏乘），请核对：${list.slice(0, 12).join('；')}${list.length > 12 ? ` 等 ${list.length} 处` : ''}。`]); }
  { const L = ledger(); S.ledger = L; const c = s => L.idRows.filter(e => e.st.startsWith(s)).length;
    if (L.tplBad.length) out.push(['bad', `构件类型检查：图上提到但没有算到的有 ${L.tplBad.map(t => t.name).join('、')}，请核对。`]);
    out.push([L.bad.length ? 'bad' : 'ok', `完整性核对：构件表/图上共 ${L.idRows.length} 个编号，已计入 ${c('✓')} 个，推算待确认或只在重复/引用中出现 ${c('!')} 个，没算到 ${c('✗')} 个${L.bad.length ? '：' + L.bad.map(e => e.id + '（' + e.st.slice(2) + '）').join('、') : ''}。`]); }
  for (const w of (S.xwarn || []).concat(R.warnings || []).filter(w => /不一致/.test(w)).slice(0, 20)) out.push(['mid', w]);
  // 上层平面里的柱，下层平面同一位置没找到柱、也没有梁：支承关系没有依据，按落地计入了，出结果前提醒
  { const fr = S.rows.filter(r => r.colFree && r.inc && r.st !== 'dup');
    if (fr.length) out.push(['bad', `上层平面里有 ${fr.reduce((a, r) => a + r.n, 0)} 根柱在下层平面同一位置没找到柱、也没有梁穿过（${fr.slice(0, 6).map(r => `${r.grp} ${r.id}×${r.n}`).join('；')}），暂按落地（从柱底算起）计入，共 ${fmt(fr.reduce((a, r) => { const c = calc(r); return a + (isNaN(c.W) ? 0 : c.W); }, 0) / 1000, 2)} t（不含节点件），请核对是不是落在别的构件上`]); }
  // 刚架榀数交叉核对：各刚架编号在平面图上数出的榀数合计，应接近平面图一个方向的轴线根数（一般每根轴线一榀，山墙用抗风柱时少 2 榀）。
  //   对不上时多半是平面图编号写法和立面不一样、或平面图上没标编号——这类错一出就是几百吨，必须放在最前面报警
  { const fc = R.frameCnt || {}, ids = R.frameIds || [];
    if (ids.length) {
      const none = ids.filter(id => !(fc[id] > 0)), tot = ids.reduce((a, id) => a + (fc[id] || 0), 0);
      let nNum = 0, nLet = 0;
      for (const [t, labs] of Object.entries(R.viewAxes || {})) { if (/立面|剖面|详图|大样|节点|示意/.test(t)) continue;
        nNum = Math.max(nNum, labs.filter(x => /^\d{1,3}$/.test(x.trim())).length); nLet = Math.max(nLet, labs.filter(x => /^[A-Z]{1,2}$/.test(x.trim())).length); }
      const near = n => n >= 3 && tot >= 0.6 * n - 1 && tot <= 1.15 * n + 1;
      if (none.length) out.push(['bad', `刚架 ${none.join('、')} 在平面图上没数到编号（榀数），各按 1 榀列为推算。请核对平面图上的刚架编号写法是否和立面一致、是否漏标。`]);
      if (nNum >= 3 || nLet >= 3) out.push(near(nNum) || near(nLet) ? ['ok', `刚架榀数核对：平面图上数出 ${ids.length} 种刚架共 ${tot} 榀，和轴线根数（${near(nNum) ? '数字轴 ' + nNum : '字母轴 ' + nLet} 根）对得上。`]
        : ['bad', `刚架榀数核对：平面图上数出 ${ids.length} 种刚架共 ${tot} 榀，但平面图轴线是数字轴 ${nNum} 根、字母轴 ${nLet} 根，对不上（一般每根轴线一榀，山墙用抗风柱时少 2 榀）。请核对各刚架榀数。`]); } }
  const used = new Set(S.rows.filter(r => r.n > 0).flatMap(r => [r.id, r.tbId]).filter(Boolean)); // 无编号线按表里同类构件取规格的，表里那个编号也算用到了
  const missing = [...R.specMap.keys()].filter(id => !used.has(id) && !/^(L|H|C|Z|T|I|U|PL|BH|HN|HW|HM|Φ|φ)$/i.test(id)); // 只是截面形状字母的不是编号
  const delIds = deletedIds(R), miss2 = missing.filter(id => !delIds.has(id)), gone = missing.filter(id => delIds.has(id));
  if (gone.length) out.push(['mid', `构件表里有、图上没找到的 ${gone.join('、')}：图上有修改批注写了“删除/取消 ${gone.join('、')}”，按已删除处理、没有计入，请核对`]);
  if (miss2.length) out.push(['bad', `构件表里有、但图上没找到的编号 ${miss2.length} 个：${miss2.join('、')}（可能漏算，或只在详图里出现）`]);
  else if (!gone.length) out.push(['ok', '构件表里的编号都在图上找到了。']);
  // 图上标了很多处、构件表里没有规格的编号（如连廊雨篷梁 YPL2）：没法算，出结果前提醒
  { const ns = (R.noSpecIds || []).filter(x => !S.rows.some(r => r.id === x.id && r.inc));
    if (ns.length) out.push(['bad', `图上有编号、构件表里没有规格、也找不到可参照规格的构件（详图里没写截面、构件表里没有同名或同类编号，或编号旁量不到构件线），没法估重量，没算进总量：${ns.slice(0, 6).map(x => `${x.id}（${x.titles.slice(0, 2).map(t => `「${t.t}」${t.n} 处`).join('、')}）`).join('；')}。请按详图或深化图补上规格。`]); }
  const noLine = S.rows.filter(r => r.st === 'x' && !r.leadMiss);
  if (noLine.length) out.push(['bad', `${noLine.length} 行写了编号但没找到构件线：${[...new Set(noLine.map(r => r.id))].join('、')}，需输入长度才会计入。`]);
  // 编号的引线没指到同类构件：不自动改规格（图上没有适用范围），给出“如果按这个编号算”大概差多少，供核对
  { const lm = S.rows.filter(r => r.st === 'x' && r.leadMiss && r.spec?.wPerM), msg = [];
    for (const r of lm) { const cat = sumCat(r), nb = S.rows.filter(q => q !== r && q.inc && q.grp === r.grp && q.spec?.wPerM && q.len > 0 && sumCat(q) === cat);
      if (!nb.length) { msg.push(`${r.grp} ${r.id}（${r.specText}）×${r.n} 处：同图没有同类构件可比`); continue; }
      const byS = new Map(); for (const q of nb) byS.set(q.spec.wPerM, (byS.get(q.spec.wPerM) || 0) + q.n * q.len);
      const w0 = [...byS].sort((a, b) => b[1] - a[1])[0][0], ls = nb.flatMap(q => Array(Math.min(q.n, 200)).fill(q.len)).sort((a, b) => a - b), L = ls[Math.floor(ls.length / 2)];
      const dkg = (r.spec.wPerM - w0) * L / 1000 * r.n; if (Math.abs(dkg) < 5) continue; // 和图上构件原规格一样重：算法上没差别，不提醒
      msg.push(`${r.grp} ${r.id}（${r.specText}，${fmt(r.spec.wPerM, 1)} kg/m）×${r.n} 处：引线没指到同类构件，图上也没画适用范围，按图上构件原规格（${fmt(w0, 1)} kg/m）计了；如果每处指的是一根、长约 ${fmt(L / 1000, 1)} m，按 ${r.id} 计会${dkg >= 0 ? '多' : '少'} ${fmt(Math.abs(dkg) / 1000, 2)} t；如果指的是一片（如檩距加密区），差得更${dkg >= 0 ? '多' : '多（往少的方向）'}`); }
    if (msg.length) out.push(['bad', `编号写了、引线也画了，但没法确定指的是哪根：${msg.join('；')}。请按图核对这些编号的适用范围。`]); }
  const noSpec = S.rows.filter(r => r.inc && !r.spec);
  if (noSpec.length) out.push(['bad', `${noSpec.length} 行计入了但没有规格，重量无法计算。`]);
  // 屋面次檩：要看屋面做法（内板上置/下置）
  { const roofW = S.rows.filter(r => (r.inc || r.pend) && /屋面檩条/.test(r.cat || '') && r.len); const rb = R.roofBuild || {};
    if (roofW.length) { const Lm = roofW.reduce((a, r) => a + r.n * r.len, 0) / 1000;
      if (rb.mode === 'down') out.push(['ok', `图中写明“${rb.text.slice(0, 30)}”：内板下置，外板直接放在主檩上，不需要屋面次檩。`]);
      else if (rb.mode === 'up' && $('sp2on')?.value !== '1') out.push(['mid', `${rb.src ? '「' + rb.src + '」' : '图'}中屋面做法写有“${rb.text.slice(0, 30)}”，可能是屋面内板上置（需要次檩，约 ${Lm.toFixed(0)} m）。请在“参数”里把“屋面内板上置”选为“确认上置”，次檩才会计入。`]);
      else if (rb.mode === 'up') out.push(['mid', `${rb.src ? '「' + rb.src + '」' : '图'}中屋面做法写有“${rb.text.slice(0, 30)}”：内板上置，外板要靠次檩托起。${S.rows.some(r => r.id === '次檩') ? '已确认上置，按主檩总长（约 ' + Lm.toFixed(0) + ' m）计入“屋面次檩”' + (rb.spec ? '' : '，规格按参数') + '。' : '请提供次檩规格后补算。'}`]);
      else if ($('sp2on')?.value === '1') out.push(['mid', `已在参数中确认屋面内板上置，次檩按每根屋面主檩一道（约 ${Lm.toFixed(0)} m）计入。`]);
      // 说明里写了屋面恒载组成、又没提内板/底板/双层板：多半是单层板（加保温层），不需要次檩
      else if (rb.load && !rb.loadInner) out.push(['mid', `${rb.loadSrc ? '「' + rb.loadSrc + '」' : '图'}中屋面恒载写的是“${rb.load.slice(0, 40)}”，没有提到屋面内板、底板或双层板，看不出屋面是双层板（墙面的“内板”、拉条的“双层”不算），一般不需要屋面次檩，没有计入。如果建筑屋面做法是双层板、内板放在檩条上面，每根主檩上还要加一道次檩（约 ${Lm.toFixed(0)} m）。`]);
      else out.push(['mid', `${(S.extraNames || []).length ? '上传的图纸里' : '结构图里'}没有屋面做法（双层板内板是上置还是下置）${(S.extraNames || []).length ? '' : '，可以把建筑施工图一起选上再算'}。如果是内板上置，每根主檩上还要加一道次檩（约 ${Lm.toFixed(0)} m）；内板下置则不需要。请看建筑屋面做法确认，并告诉我次檩规格。`]); } }
  // 雨篷/雨棚图里写了梁截面、梁却没算到（常见：只画典型一跨、梁不写编号，只写“雨篷梁”，根数要看建筑图或荷载平面上的雨篷范围）
  { const norm = s0 => (s0 || '').toUpperCase().replace(/\s/g, ''), live = S.rows.filter(r => (r.inc || r.pend) && r.n > 0 && r.len > 0);
    const used = new Set(live.map(r => norm(r.specText)));
    const miss = (R.canopyTxt || []).map(c => ({ ...c, left: c.specs.filter(s0 => !used.has(norm(s0))) }))
      .filter(c => c.left.length && !live.some(r => r.grp.startsWith(c.title) && /^(H|H2|I|BOX|HN)$/.test(r.spec?.kind || '')));
    if (miss.length) out.push(['bad', `雨篷/雨棚图里写了梁截面，但清单里没有算到这些梁：${miss.map(c => `「${c.title}${c.bldg ? '（' + c.bldg + '）' : ''}」${c.left.join('、')}`).join('；')}。这类图常常只画典型一跨、梁不写编号，根数要看建筑图或荷载平面上的雨篷范围，请核对后在清单里补上。`]); }
  // 墙面板铺向原则（横铺板：每跨 1 道拉条 + 竖向墙面次檩；竖铺板：每跨 2 道拉条）的核对
  { const Wl = S.wall || {}, vs = Wl.views || [];
    if (vs.length) { const hs = h => Object.entries(h).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} 跨各 ${t} 道`).join('、');
      const short = g => g.replace(/墙面檩条布置图|檩条立面布置图|墙檩布置图|墙梁布置图|立面图/, '');
      if (Wl.both) out.push(['mid', `图上墙面板铺向前后不一致（“${(Wl.det.hText || '').slice(0, 24)}”和“${(Wl.det.vText || '').slice(0, 24)}”），没有自动定。请在参数“墙面板铺向”里选横铺或竖铺。`]);
      if (!Wl.byParam && (Wl.det.scoped || []).length) out.push(['mid', `图上写有只管部分墙面的铺向：${[...new Set(Wl.det.scoped.map(x => '“' + x.text.slice(0, 30) + '”'))].slice(0, 3).join('、')}，网页没有自动套到具体哪面墙，请核对；需要时在参数“墙面板铺向”里选。`]);
      if (Wl.conflict.length) out.push(['mid', `墙面拉条道数和原则不一致，按图上画的计：${Wl.conflict.map(c => `${c.grp}（${hs(c.hist)}；${c.dirT}原则每跨 ${c.k} 道）`).join('；')}。请核对是图纸要求，还是原则要调整。`]);
      if (Wl.partial.length) out.push(['mid', `这些墙面只有少数几跨画了拉条：${Wl.partial.map(p => `${p.grp}（${p.drawn}/${p.bays} 跨）`).join('、')}。没画的跨网页没有自动补；如果图上写了“其余各跨同”，请按图补上。`]);
      if (Wl.add.length) { const g = new Map(); for (const a of Wl.add) { const key = `${a.dirT}原则（${a.how}）`; (g.get(key) || g.set(key, []).get(key)).push(`${short(a.grp)} ${a.what}`); }
        out.push(['mid', `图上没画、按墙面板铺向原则推算的（不是图上读出的数量，清单里是“推算”行，已计入总量）：${[...g].map(([key, xs]) => `按${key}：${xs.join('；')}`).join('。')}。`]); }
      if ((Wl.vgNoSpec || []).length) out.push(['bad', `竖向墙面次檩（Π50/Π100 折件）规格没填，这些墙只算了根数和长度、没有重量：${[...new Set(Wl.vgNoSpec)].map(short).join('、')}。请在参数“Π50 / Π100 折件规格”里填。`]);
      else if (Wl.add.some(a => /Π/.test(a.what))) out.push(['mid', `竖向墙面次檩按 Π 型折件推算（图上没画的墙才补）：跨中 Π50 按“${$('pi50')?.value || ''}”、柱位 Π100 按“${$('pi100')?.value || ''}”计入；这两个规格图上没有，是参数里的，请核对。`]);
      if (Wl.noDir.length) out.push(['mid', `这些墙面图上没画拉条：${Wl.noDir.map(a => `${a.grp}（${a.bays} 跨）`).join('、')}；墙面板横铺还是竖铺，图上也没写。请在参数“墙面板铺向”里选：横铺按每跨 1 道拉条 + 竖向墙面次檩推算，竖铺按每跨 2 道拉条推算。`]);
      if (!Wl.conflict.length && !Wl.noDir.length && !Wl.add.length && !Wl.both) { const dr = vs.filter(v => v.drawn);
        if (dr.length) out.push(['ok', `墙面拉条按图上画的计（${dr.slice(0, 6).map(v => `${short(v.grp)} ${Object.keys(v.hist).length > 1 ? hs(v.hist) : '每跨 ' + v.mode + ' 道'}`).join('、')}${dr.length > 6 ? ' 等' : ''}）。${dr.some(v => v.dir) ? '和墙面板铺向原则一致。' : '墙面板横铺/竖铺图上没写，没有按原则核对；需要时在参数“墙面板铺向”里选。'}`]); } } }
  if (S.dups.length) { const dW = d => S.rows.filter(r => r.grp === d.b && r.st === 'dup').reduce((a, r) => { const w = calc(r).W; return a + (isNaN(w) ? 0 : w); }, 0);
    out.push(['mid', `发现 ${S.dups.length} 处重复视图，已自动只算一次（括号里是没计的重量，若其实是两处构件请核对）：${S.dups.map(d => `「${d.b}」≈「${d.a}」（${(dW(d) / 1000).toFixed(1)} t）`).join('；')}`]); }
  else out.push(['ok', '没有发现重复绘制的视图。']);
  let longN = 0, shortN = 0, devN = 0;
  for (const p of R.pieces) { const L = p.clearLen; if (L > 25000) longN++; if (L < 500) shortN++; if (p.len > 0 && Math.abs(p.axisLen - p.len) / p.len > 0.2) devN++; }
  if (longN || shortN) out.push(['mid', `长度异常：超过 25 m 的 ${longN} 根，短于 0.5 m 的 ${shortN} 根，请在预览中核对。`]);
  if (devN) out.push(['mid', `${devN} 根构件的端部延伸量超过画线长度的 20%，可能端点识别有误。`]);
  // 结构类型提示：节点板推算比例是按单层门式刚架实测定的，多层框架/吊车梁为主的项目可能偏少
  { const main = S.rows.filter(r => (r.inc || r.pend) && r.spec && r.len && /柱|梁/.test(r.cat || '') && !/门|窗|檩|雨|隅|墙/.test(r.cat || ''));
    const tot = main.reduce((s, r) => s + calc(r).W, 0), fr = main.filter(r => /框架|吊车/.test(r.cat || '')).reduce((s, r) => s + calc(r).W, 0);
    if (tot > 0 && fr / tot > 0.3) out.push(['mid', `结构类型提示：框架梁柱、吊车梁约占主构件重量的 ${Math.round(fr / tot * 100)}%。节点板、加劲肋的推算比例是按单层门式刚架的深化清单实测定的；多层框架的梁柱刚接节点、柱拼接、吊车梁支座构造更多，推算的节点板可能偏少，请重点核对。`]); }
  if (S.elevDup) out.push(['mid', `立面图/钢架详图里有 ${S.elevDup} 根梁与平面图同编号同规格，按平面图计，不重复计。`]);
  if (R.ambiguous?.length) { const m = new Map(); for (const a of R.ambiguous) { const k = a.ids.join(' / ') + '（' + (a.title || '') + '）'; m.set(k, (m.get(k) || 0) + 1); }
    out.push(['mid', `“余同”构件分不清的线 ${R.ambiguous.length} 根（长度和图层都相同，无法区分是哪个编号），未计入：${[...m].map(([k, n]) => k + ' ' + n + ' 根').join('、')}。`]); }
  const hows = new Map(); for (const p of R.pieces) if (p.how) hows.set(p.how, (hows.get(p.how) || 0) + 1);
  { const HOWN = { double: '双线轮廓识别', same: '“余同”传播', x: '交叉支撑（编号写在两根斜线交点上）', range: '“x~x轴”范围标注', leader: '引线所指那一跨', single: '单线近距匹配', bay: '图顶部编号管整跨', tick: '引线上打斜杠的各排', gap: '编号在、线漏画（按两侧同排推算）' };
    const nm = ([k, n]) => (HOWN[k] || k) + ' ' + n + ' 根'; const direct = k => k === 'x' || k === 'tick';
    const qH = [...hows].filter(([k]) => !direct(k)), dH = [...hows].filter(([k]) => direct(k));
    if (qH.length) out.push(['mid', `以下构件是按规则推出来的（清单里标“推算”，已计入总量）：${qH.map(nm).join('、')}。`]);
    if (dH.length) out.push(['mid', `以下构件按图上的标注方式自动识别，直接计入：${dH.map(nm).join('、')}。`]); }
  const odd = [...R.specMap].filter(([, v]) => v[0].spec.wPerM < 0.3 || v[0].spec.wPerM > 1500);
  if (odd.length) out.push(['bad', `规格单重异常：${odd.map(([k, v]) => k + ' ' + v[0].spec.text).join('、')}`]);
  // 视图内未注明线占比
  const byG = new Map();
  for (const r of S.rows) { const t = byG.get(r.grp) || byG.set(r.grp, { lab: 0, un: 0 }).get(r.grp); const L = (r.len || 0) * (r.n || 0); if (r.id === '未注明') t.un += L; else t.lab += L; }
  // 按无编号线总长排序，只列最长的几张（列一长串等于没报警）；图框外、不属于任何视图的线不列
  const unG = [...byG].filter(([g, t]) => g !== '（未归属图名）' && t.un > 0.2 * (t.un + t.lab) && t.un > 20000).sort((a, b) => b[1].un - a[1].un);
  if (unG.length) out.push(['mid', `这些视图里无编号的构件线较多（按长度排）：${unG.slice(0, 6).map(([g, t]) => `${g}（${(t.un / 1000).toFixed(0)} m，占 ${(t.un / (t.un + t.lab) * 100).toFixed(0)}%）`).join('、')}${unG.length > 6 ? ` 等 ${unG.length} 张图` : ''}。若是钢构件，请在清单“未注明”行填写规格。`]);
  // 柱数量核对：柱脚平面 vs 最底层柱平面
  const baseCnt = new Map(), lowCnt = new Map();
  for (const r of S.rows) { if (r.colBase) baseCnt.set(r.id, (baseCnt.get(r.id) || 0) + r.n); else if (/基础|^-?0\.|~8|1F|一层/.test(r.grp) && isColId(r.id) && r.st !== 'x') lowCnt.set(r.id, (lowCnt.get(r.id) || 0) + r.n); }
  const mis = [...baseCnt].filter(([id, n]) => lowCnt.size && (lowCnt.get(id) || 0) !== n);
  if (baseCnt.size && lowCnt.size) out.push(mis.length ? ['mid', `柱脚数量与底层柱数量不一致：${mis.map(([id, n]) => `${id} 柱脚 ${n} / 底层 ${lowCnt.get(id) || 0}`).join('；')}`] : ['ok', '柱脚数量与底层柱数量一致。']);
  const L = R.levels; // 只有真用到了推算的屋面标高（柱长按“屋面”标高算）的柱才提示
  if (L._roofGuessed && S.rows.some(r => /标高为推算值/.test(r.remark || ''))) out.push(['mid', `图中层高表没有屋面标高，已按立面图最常见的标高 ${L['屋面']} m 推算顶层柱长（这些柱列为推算），请核对。`]);
  if (L['柱顶'] !== undefined && L['屋面'] === undefined) out.push(['mid', `图中没有层高表，柱长按图中标注的柱底标高 ${L['柱底'] ?? $('lvBase').value} m 到最常见的柱顶标高 ${L['柱顶']} m 计算；个别柱顶标高不同的请核对。`]);
  if (S.proxy) out.push(['mid', `图中有 ${S.proxy} 个天正等专业软件对象（墙、门窗、天正文字），无法完整读取；钢构件一般不受影响。若构件编号是天正文字，请在天正中“导出 T3”或炸开后再上传。`]);
  out.push(['mid', '节点小件（栓钉、连接板、上下板、柱脚）按“节点小件规则”自动估算，可在左侧规则中修改或关闭。']);
  for (const m of (R.mentions || [])) if (!mentionCovered(m)) out.push(['bad', `图中提到「${m.name}」（如“${m.sample}”），但布置图上没有编号和数量，网站暂时给不出建议值，请在清单里填写。`]);
  if (S.pendW || S.ratioW) { const all = S.Wsum || 0, sh = all ? S.pendW / all : 0;
    out.push(['mid', `按规则推算的量共 ${((S.pendW + S.ratioW) / 1000).toFixed(2)} t，已计入总量（依据见“推算项”和清单中“推算”行）。` +
      (sh > 0.25 ? `其中构件推算 ${(S.pendW / 1000).toFixed(0)} t，占总量的 ${(sh * 100).toFixed(0)}%，比例较高：总重准不准主要看这些推出来的长度和数量，请先核对推算清单里重量最大的几项。` : '')]); }
  // 红灯在前、提示居中、通过的放最后：真正的问题不被一长串提示淹没
  const ord = { bad: 0, mid: 1, ok: 2 }; return out.map((o, i) => [o, i]).sort((a, b) => (ord[a[0][0]] ?? 1) - (ord[b[0][0]] ?? 1) || a[1] - b[1]).map(a => a[0]);
}
function renderSide() {
  // 推算项全部计入总重；“其中推算”只说明多少是推出来的。有疑问的项在结果上方“出结果前请先看”里集中列出
  let W = 0, A = 0, N = 0, Wok = 0, studs = 0, bolts = 0, Wq = 0, Wr = 0; const cats = new Map(); const P = rules(); const qList = [];
  for (const r of S.rows) {
    if (!r.inc) continue; const c = calc(r); const ps = partsFor(r, P);
    for (const p of ps) { if (p.stud) studs += p.count; if (p.bolt) bolts += p.count; if (!p.stud) { const pc = partCat(p, r); const k = cats.get(pc) || { W: 0 }; k.W += p.bolt ? p.kg : p.kg * p.q; cats.set(pc, k); } if (p.ratio) Wr += p.kg; }
    const pk = partsKg(ps); W += pk; A += partsM2(ps);
    if (r.st === 'info' || isNaN(c.W)) continue;
    W += c.W; if (isM2(c.u)) A += c.A; N += r.n || 0; if (r.st === 'ok') Wok += c.W;
    if (r.st === 'q') { Wq += c.W; qList.push([r, c.W + pk]); }
    if (r.anchor) bolts += r.n || 0;
    const sc = sumCat(r), k = cats.get(sc) || { W: 0 }; k.W += c.W; cats.set(sc, k);
  }
  $('kW').textContent = W ? fmt(W / 1000, 2) + ' t' : '—';
  $('kA').textContent = A ? fmt(A, 0) + ' m²' : '—';
  $('kN').textContent = N ? N.toLocaleString() + ' 件' : '—';
  $('kQ').textContent = W ? (Wok / W * 100).toFixed(0) + '%' : '—';
  $('kP').textContent = (Wq + Wr) ? fmt((Wq + Wr) / 1000, 2) + ' t' : '0';
  $('kD').textContent = W ? `按图确定 ${fmt((W - Wq - Wr) / 1000, 2)} t，推算 ${fmt((Wq + Wr) / 1000, 2)} t，合计 ${fmt(W / 1000, 2)} t` : '';
  S.pendW = Wq; S.ratioW = Wr; S.Wsum = W;
  // 最上方醒目横幅：图上没画、按规则估的“待确定”项（已计入），和没计入、要补的
  { const C = S.craneAcc, tb = S.rows.filter(r => r.tbd && r.inc), yes = [], no = [];
    // 同一编号几行（长度不同）合成一条列出
    const tbG = new Map(); for (const r of tb) { const w = calc(r).W; if (isNaN(w)) continue; const k = r.tbdUnit ? r.id : r.key; const o = tbG.get(k) || tbG.set(k, { r, n: 0, L: 0, w: 0 }).get(k); o.n += r.n; o.L += r.n * (r.len || 0); o.w += w; }
    for (const { r, n, L, w } of tbG.values()) yes.push([`${r.id}`, r.tbdUnit ? `${n} ${r.tbdUnit}，共 ${fmt(L / 1000, 0)} m` : `${n} ${r.key.endsWith('stop') ? '个' : '条'}${r.key.endsWith('stop') ? '' : ' × ' + fmt(r.len / 1000, 0) + ' m'}`, w, r.remark]);
    const off = S.rows.filter(r => r.tbd && !r.inc);
    for (const r of off) no.push([r.id, r.tbdOff && !r.userOff ? r.tbdOff : '清单里这一行被取消了，没计入']);
    if (C) {
      if (C.truss && !S.R.craneWalk) no.push(['制动桁架', `图上写了“${C.truss.slice(0, 24)}”：有制动桁架一般就没有走道板，所以没估走道板和栏杆；制动桁架本身要按详图另算`]);
      const Lm = C.Lrail / 1000; no.push(['吊车轨道', `${C.lines} 条轨道线共约 ${fmt(Lm, 0)} m，` + (C.rkg ? `按图上 ${C.rkg} kg/m 约 ${fmt(Lm * C.rkg / 1000, 1)} t` : C.rail ? `图上写“${C.rail.slice(0, 24)}”，单重没写` : '图上没写轨道型号') + '。轨道一般随吊车或另项采购，没计入；要算请告诉我']);
      if (C.brkPl && !C.truss) no.push(['制动板', `图上提到“${C.brkPl.slice(0, 24)}”，如果制动板没画在吊车梁截面里，要另算`]); }
    const tw = yes.reduce((a, y) => a + y[2], 0), twQ = tb.filter(r => r.st === 'q').reduce((a, r) => a + (calc(r).W || 0), 0), other = Wq + Wr - twQ;
    S.tbd = { yes, no, tw, other };
    const el = $('tbd'); if (el) { if (!yes.length && !no.length) { el.hidden = true; el.innerHTML = ''; } else { el.hidden = false;
      el.innerHTML = `<h2>⚠ 待确定项：图上没画，按规则估的量 ${fmt(tw / 1000, 2)} t 已计入总重</h2>` +
        (yes.length ? `<table>${yes.map(([id, q, w, why]) => `<tr><td><span class="tag">待确定·已计入</span></td><td><b>${esc(id)}</b></td><td>${esc(q)}</td><td><b>${fmt(w / 1000, 2)} t</b></td><td style="color:#555">${esc(why)}</td></tr>`).join('')}</table>` : '') +
        (no.length ? `<table>${no.map(([id, why]) => `<tr><td><span class="tag no">没计入</span></td><td><b>${esc(id)}</b></td><td colspan="3">${esc(why)}</td></tr>`).join('')}</table>` : '') +
        `<p>其他按规则推算的量（柱高、分区檩条、连接板比例等）共 ${fmt(other / 1000, 2)} t，也已计入，明细见下面“推算项”。</p>`; } } }
  S.bench = bench(W, S.R.footprint); renderBench();
  const top = qList.sort((a, b) => b[1] - a[1]); S.qList = top;
  S.ledger = ledger();
  S.checks = selfCheck();
  // 图纸全覆盖：每张图（布局、图框、小图名）都过一遍，有构件内容却没被任何算量模块用到的图、清单里没有的刚架编号，放在结果最前面红框里
  try { S.cov = coverage(); } catch (e) { S.cov = null; console.error('coverage', e); }
  const notIn = S.rows.filter(r => !r.inc && (r.st === 'x' || r.alertX || (!r.spec && r.st !== 'dup' && r.st !== 'info' && r.id !== '未注明')));
  S.notIn = notIn;
  const bad = S.checks.filter(([lv]) => lv === 'bad');
  const pendHtml = (top.length || Wr) ? `<p class="mid"><b>按规则推算的量（已计入上面的总重）共 ${fmt((Wq + Wr) / 1000, 2)} t，按重量从大到小：</b></p>` +
    top.slice(0, 40).map(([r, w]) => `<p class="mid">! ${esc(r.grp)} · ${esc(r.id)} ${esc(r.specText)} × ${r.n}${r.len ? '，长 ' + r.len + 'mm' : ''}：${fmt(w / 1000, 2)} t。依据：${esc(r.remark || '按规则推算')}</p>`).join('') +
    (Wr ? `<p class="mid">! 连接板/加劲肋（图上没有画，按主构件重量比例估）：${fmt(Wr / 1000, 2)} t。比例 ${P.pa.join('/')} %（门式刚架柱/箱形或框架柱/刚架梁/其他H梁/其他H柱/吊车柱）。</p>` : '') +
    (top.length > 40 ? `<p class="note">…另有 ${top.length - 40} 项，见清单中标“推算”的行，或 Excel“提醒”页。</p>` : '') : '<p class="ok">✓ 没有推算项，总重全部来自图上直接对应的构件。</p>';
  const missHtml = (S.ledger?.tplBad || []).map(t => `<p class="bad">✗ 构件类型「${esc(t.name)}」：图上提到 ${t.seen} 处（如“${esc(t.sample)}”），但清单里没有算到。</p>`).join('') +
    (S.ledger?.bad || []).map(e => `<p class="bad">✗ 编号 ${esc(e.id)}（${esc(e.spec)}${e.name ? ' ' + esc(e.name) : ''}）：${esc(e.st.slice(2))}，图上标注 ${e.n} 次。</p>`).join('') +
    (S.R.mentions || []).filter(m => !mentionCovered(m)).map(m => `<p class="bad">✗ 图中提到「${esc(m.name)}」（如“${esc(m.sample)}”${m.title ? '，见' + esc(m.title) : ''}），但布置图上没有编号和数量，没有算进去。</p>`).join('');
  $('pend').innerHTML = pendHtml + missHtml;
  // 结果上方：出结果前请先看（红灯、推算量最大的几项、没算进去的）
  const al = [];
  if (S.cov) { const c = S.cov, sm = c.summary;
    al.push(c.bad.length ? `<div class="covbox bad"><h2>✗ 有 ${c.bad.length} 处图纸可能没读到</h2><p>网站把 DWG 里的 ${sm.nSheets} 张图框、${sm.nViews} 个图名逐张过了一遍。下面这些图上有构件截面、编号或刚架编号，但清单里一根都没有，可能漏读，请先看这里（每张图的归类和去向见“图纸清单”）：</p>${c.bad.slice(0, 30).map(t => `<p>✗ ${esc(t)}</p>`).join('')}${c.bad.length > 30 ? `<p>…另有 ${c.bad.length - 30} 处，见 Excel“提醒”页。</p>` : ''}</div>`
      : `<div class="covbox"><p>✓ 每张图都过了一遍：${sm.nSheets} 张图框、${sm.nViews} 个图名，${sm.used} 个算进了清单，其余是说明、节点、荷载这类不含要算构件的图（逐张去向见“图纸清单”）。</p></div>`);
    for (const t of c.mid.slice(0, 12)) al.push(`<p class="mid">! ${esc(t)}</p>`); }
  for (const [, t] of bad) al.push(`<p class="bad">✗ ${esc(t)}</p>`);
  if (missHtml) al.push(missHtml);
  if (notIn.length) al.push(`<p class="bad">✗ 没有计入的：${notIn.slice(0, 8).map(r => `${esc(r.grp)} · ${esc(r.id)}${r.n ? ' ×' + r.n : ''}（${esc(!r.spec ? '缺规格' : r.st === 'x' ? '图上没量到长度' : '判断为混入的线')}）`).join('；')}${notIn.length > 8 ? ` 等 ${notIn.length} 项` : ''}。</p>`);
  if (top.length || Wr) al.push(`<p class="mid">! 总重里有 ${fmt((Wq + Wr) / 1000, 2)} t 是按规则推算的（已计入），重量最大的几项：${top.slice(0, 6).map(([r, w]) => `${esc(r.grp)} · ${esc(r.id)} ${fmt(w / 1000, 1)} t`).join('；')}${Wr ? `；连接板/加劲肋按比例估 ${fmt(Wr / 1000, 1)} t` : ''}。依据见右侧“推算项”和 Excel“提醒”页。</p>`);
  if (studs) { const sd = studRule(P); S.studNote = `栓钉共 ${studs.toLocaleString()} 个（只计个数）：写了楼板厚度/组合楼板的平面和楼层梁上，按间距 ${sd.s}mm、${sd.byWidth ? '栓钉详图分一排/二排，翼缘宽大于 200 按两排，其余一排' : `每根梁 ${sd.rows} 排`}计${sd.src.length ? `（图上：${sd.src.slice(0, 3).join('；')}）` : '（图上没写间距和排数，按默认）'}；${sd.dFrom === 'drawing' ? `直径按图 M${sd.d}` : '图上没写栓钉直径，按 M19 命名'}${(() => { const o = Object.entries(sd.byId).filter(([, v]) => v.d !== sd.d || (v.rows && v.rows !== sd.rows)); return o.length ? `；节点选用表里各梁的剪力钉规格不同，按表计：${o.map(([k, v]) => `${k} M${v.d}${v.rows ? ' ' + v.rows + '排' : ''}`).join('、')}` : ''; })()}，请核对`;
    al.push(`<p class="mid">! ${esc(S.studNote)}</p>`); } else S.studNote = '';
  // 典型雨篷（一跨 × 处数）、楼梯花纹钢板（按楼梯平面尺寸）：推算依据放在结果前面
  S.extraNotes = [];
  if (S._axMulG) for (const [g, k] of S._axMulG) S.extraNotes.push(`「${g}」图名写了 ${k} 根轴线，按这张图代表 ${k} 处、图里构件根数×${k} 计入；如果其实只指一处（比如两轴之间），请告诉我`);
  if (S._tieSusp) S.extraNotes.push(`可能重复：${[...S._tieSusp].slice(0, 6).join('；')}。这些立面最上面一排（柱顶）的系杆，屋面结构平面里也有同编号系杆，但根数或长度对不上，判不清是不是同一批，两边都计入了，请核对`);
  { const kgOf = rs => rs.reduce((a, r) => { const w = calc(r).W; return a + (isNaN(w) ? 0 : w) + partsKg(partsFor(r, P)); }, 0);
    for (const c of S.canopyNote || []) { const rs = S.rows.filter(r => r.inc && r.grp === c.title && r.key.startsWith('T|'));
      S.extraNotes.push(`${c.why}。已按 ${c.N} 处计入，共 ${fmt(kgOf(rs) / 1000, 2)} t（雨篷梁、檩条、撑杆、斜拉条，含节点件）${c.found ? '' : '；把建筑平面图一起选上再算，网页会自动数雨篷有几处'}，请核对`); }
    // 构件表里没有规格、按同套图里的参照估了规格的编号（如连廊雨篷梁 YPL2）：写明参照了什么、怎么估的、估了多重
    for (const e of S.R?.noSpecEst || []) { const rs = S.rows.filter(r => r.inc && (r.id === e.id || String(r.id || '').startsWith(e.id + ' ')));
      const Ltx = e.Lmin ? (Math.abs(e.Lmax - e.Lmin) < 50 ? `每根约 ${fmt(e.Lmin / 1000, 2)} m` : `每根 ${fmt(e.Lmin / 1000, 2)}~${fmt(e.Lmax / 1000, 2)} m`) : '';
      S.extraNotes.push(`${e.id} 构件表里没有规格，已估重量计入（推算）：图上 ${e.n} 根${Ltx ? '，' + Ltx : ''}${e.spec ? `，按 ${e.spec}${e.wPerM ? `（${fmt(e.wPerM, 1)} kg/m）` : ' '}算` : ''}，共 ${fmt(kgOf(rs) / 1000, 2)} t${rs.some(r => /拉杆/.test(r.id)) ? '（含配的拉杆）' : ''}。` +
        `怎么估的：${e.how}。可信程度：${e.level || '中'}${{ 高: '（同一位置的图上写了截面）', 较高: '（构件表里同名构件的规格）', 中: '（同类构件里长度最接近的规格）', 低: '（只按编号相近的构件，最不可靠）' }[e.level] || ''}。请按详图或深化图核对规格`); }
    // 雨篷图里构件线旁直接写截面（没编号）的：按线量了计入；典型做法（没有轴号）的按每张图 1 处，处数要看建筑图
    for (const c of S.R?.canopySec || []) { const g = c.bldg ? `${c.title}（${c.bldg}）` : c.title, rs = S.rows.filter(r => r.inc && r.grp === g && r.id === '无编号（图上直接写截面）'); if (!rs.length) continue;
      S.extraNotes.push(c.located ? `「${g}」里构件线旁直接写截面、没有编号的 ${c.n} 根构件，已按图上的线量长度计入，共 ${fmt(kgOf(rs) / 1000, 2)} t${c.k !== 1 ? `（这张详图是放大 ${c.k} 倍画的，已按和平面图同样两根轴线的间距换算）` : ''}${c.kBad ? `（${c.kBad}，比例不可靠，暂按图上原长算，长度可能不对）` : ''}，请核对`
        : `「${g}」是典型做法（图上没有轴号、没写位置、没标尺寸）：构件线旁直接写截面的 ${c.n} 根构件先按 1 处、按图上画的长度计入，共 ${fmt(kgOf(rs) / 1000, 2)} t。结构图里没写有几处、每处多宽，实际往往不止 1 处：请按建筑图核对处数和宽度（这类门头雨篷手算一般按每个门洞宽度分别算）`); }
    // 平面图里另标编号的外挑梁和刚架立面柱外侧的外挑梁是同一批：只算一次
    for (const [id, u] of Object.entries(S.R?.frameDupIds || {})) {
      if (u.noLine) { S.extraNotes.push(`平面图里的 ${id}（构件表：${u.name} ${u.spec}，${u.n} 处）只写了编号、没画能量长度的线；截面和个数（${u.n} 处 ≈ ${u.nOut} 榀）跟刚架立面（${u.frames}）柱外侧的外挑梁对得上，按刚架立面计入，没有另算${u.n !== u.nOut ? `；平面多出（或少）${Math.abs(u.n - u.nOut)} 处没对上，${u.n > u.nOut ? '多出的没有计入' : ''}` : ''}。平面上没画线，没法按轴线位置逐根核对，请核对两边是不是同一批梁`); continue; }
      if (!u.unsure) { S.extraNotes.push(`平面图里的 ${id}（构件表：${u.name} ${u.spec}，${u.n} 处）就是刚架立面（${u.frames}）柱外侧的外挑梁（规格、根数一样，平面每根 ${fmt(u.Lp / 1000, 2)} m、立面每榀外挑 ${fmt(u.Lf / 1000, 2)} m，${u.nAx} 根都在刚架轴线上）：按刚架立面计（立面写得更细，有变截面段、个别榀改过截面），平面图这 ${u.n} 处不重复计`); continue; }
      const rs = S.rows.filter(r => r.inc && !r.frame && r.id === id), kg = kgOf(rs), why = [];
      if (!u.lenOk) why.push(`长度对不上（平面每根约 ${fmt(u.Lp / 1000, 2)} m，立面每榀外挑约 ${fmt(u.Lf / 1000, 2)} m）`);
      if (!u.axOk) why.push(`位置对不上（平面 ${u.nP} 根里只有 ${u.nAx} 根落在轴线上，刚架都在轴线上）`);
      S.extraNotes.push(`可能重复：平面图里的 ${id}（构件表：${u.name} ${u.spec}，${u.n} 处）和刚架立面（${u.frames}）柱外侧的外挑梁规格、根数都对得上，但${why.join('、')}，判不清是不是同一批，两边都计入了总量。如果是同一批，总量多算了约 ${fmt(kg / 1000, 2)} t，请核对`); }
    const sp = S.rows.filter(r => r.inc && /^M\|(梯段板|平台板)\|/.test(r.key));
    if (sp.length) { const part = o => { const rs = sp.filter(r => /室外/.test(r.sumFix || '') === o); if (!rs.length) return '';
        const ar = k => rs.filter(r => r.key.includes(k)).reduce((a, r) => a + r.n * r.len * (r.spec?.dims?.w || 0) / 1e6, 0), a1 = ar('梯段板'), a2 = ar('平台板');
        return `${o ? '室外' : '室内'} ${fmt(a1 + a2, 0)} m²（梯段 ${fmt(a1, 0)}、平台 ${fmt(a2, 0)}）${fmt(kgOf(rs) / 1000, 2)} t`; };
      const st0 = (S.R?.stairPlates || [])[0] || {}, rTxt = st0.risers === false ? `梯段只算踏面（${st0.riserWhy}）` : `梯段按踏面 + 踢面折板算（每跑 = 水平长 + 一跑高；${st0.riserWhy || ''}）`;
      S.extraNotes.push(`楼梯花纹钢板按楼梯平面图尺寸推算（已计入）：${[part(false), part(true)].filter(Boolean).join('；')}。${rTxt}，跑数 =（最高 − 最低标高）÷ 相邻标高差；平台进深取梯段两头的尺寸、宽取楼梯总宽，每跑一块平台；单重按 GB/T 33974 花纹钢板${st0.pat || '扁豆形'} ${st0.kgm2 || ''} kg/m²${st0.patGuess ? '（图上没写花纹形状，按扁豆形）' : ''}。请按楼梯详图核对`); } }
  for (const t of S.extraNotes) al.push(`<p class="mid">! ${esc(t)}</p>`);
  $('alerts').innerHTML = al.length ? al.join('') : '<p class="ok">✓ 没有需要特别核对的地方。</p>';
  const arr = [...cats].sort((a, b) => sumRank(a[0]) - sumRank(b[0]) || b[1].W - a[1].W), mx = Math.max(1, ...arr.map(a => a[1].W));
  $('bars').innerHTML = arr.map(([k, v]) => `<div><span>${esc(k)}</span><i style="width:${(v.W / mx * 100).toFixed(1)}%"></i><span class="n">${fmt(v.W, 0)}</span></div>`).join('') + `<p class="note">栓钉 ${studs.toLocaleString()} 个，地脚螺栓 ${bolts.toLocaleString()} 根</p>`;
  if (S.cov) { const c = S.cov, LV = { ok: '✓', mid: '!', bad: '✗', info: '—' }, kg = w => w > 0.5 ? fmt(w / 1000, 2) + ' t' : '';
    const tr = (lv, a) => `<tr class="${lv}">${a.map(x => `<td>${esc(String(x ?? ''))}</td>`).join('')}</tr>`;
    $('covlist').innerHTML = `<p class="note">${c.summary.nSheets} 张图框、${c.summary.nViews} 个图名；✗ = 有构件内容但没读到，! = 请核对，— = 不含要算的构件。</p><table><tr><th>图框</th><th>图名</th><th>归类</th><th>计入</th><th>用在哪 / 说明</th></tr>` +
      c.layouts.filter(l => l.lv === 'bad').map(l => tr('bad', ['布局', l.name, '', '', l.st])).join('') +
      c.sheets.map(sh => sh.titles.length ? sh.titles.map(e => tr(e.lv, [`${LV[e.lv]} 第${sh.si + 1}张${sh.no ? ' ' + sh.no : ''}`, e.grp, e.kind + (e.by !== '图名' ? '（按图面内容）' : ''), kg(e.incW), e.lv === 'ok' ? e.cats.slice(0, 3).join('；') : e.st + (e.content && e.lv !== 'info' ? '。图面：' + e.content : '')])).join('')
        : tr(sh.lv, [`${LV[sh.lv]} 第${sh.si + 1}张${sh.no ? ' ' + sh.no : ''}`, sh.name ? `（图签：${sh.name}）` : '（没有认出图名）', '', '', sh.st])).join('') +
      c.missFrames.map(f => tr('bad', ['✗', f.id, '刚架编号', '', `图上出现在 ${[...f.views].slice(0, 3).join('、')}，清单里没有这榀刚架`])).join('') + '</table>'; }
  $('chk').innerHTML = S.checks.map(([lv, t]) => `<p class="${lv}">${lv === 'ok' ? '✓' : lv === 'bad' ? '✗' : '!'} ${esc(t)}</p>`).join('');
  $('warns').innerHTML = '<p class="note">“已识别”= 编号和构件线直接对应；“推算”= 按规则推导（柱高、分区檩条、相邻推断、余同等），已计入总重，依据列在“推算项”里；“没量到长度”= 图上找到编号但量不到，未计入。类别和手算稿汇总表同名，节点板、加劲肋并入所属构件。可信度 = 已识别构件重量 ÷ 总重。</p>';
  $('specs').innerHTML = [...S.R.specMap].map(([k, v]) => `${esc(k)}：${esc(v[0].spec.text)}${v[0].mat ? ' ' + esc(v[0].mat) : ''}`).join('<br>');
}

// ---------- 预览 ----------
function renderGroups() {
  const gs = [...new Set(S.rows.map(r => r.grp))];
  const counts = gs.map(g => [g, S.rows.filter(r => r.grp === g && r.st !== 'x').reduce((s, r) => s + r.n, 0)]);
  $('grpSel').innerHTML = counts.map(([g, n]) => `<option value="${esc(g)}">${esc(g)}（${n} 件）</option>`).join('');
  const best = counts.slice().sort((a, b) => b[1] - a[1])[0]; if (best) $('grpSel').value = best[0];
  draw();
}
$('grpSel').onchange = () => { S.selKey = null; renderTable(); draw(); };
const cv = $('cv'); const ro = new ResizeObserver(() => draw()); ro.observe(cv);
function draw() {
  const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  const dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr;
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  if (!S.rows.length) return; $('figEmpty').style.display = 'none';
  const g = $('grpSel').value; const rows = S.rows.filter(r => r.grp === g);
  const segs = [], pts = [];
  const isPt = q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]);
  for (const r of rows) { for (const p of r.pieces) if (isPt(p.p0) && isPt(p.p1)) segs.push({ a: p.p0, b: p.p1, r, lab: p.label }); for (const q of r.pts || []) if (isPt(q)) pts.push({ p: q, r }); }
  if (!segs.length && !pts.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const ext = p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  segs.forEach(s => { ext(s.a); ext(s.b); }); pts.forEach(s => ext(s.p));
  const pad = 16, k = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad) / Math.max(1, y1 - y0));
  const T = p => [pad + (p[0] - x0) * k + (W - 2 * pad - (x1 - x0) * k) / 2, H - pad - (p[1] - y0) * k - (H - 2 * pad - (y1 - y0) * k) / 2];
  const ink = getComputedStyle(document.body).color || '#000';
  for (const s of segs) {
    const sel = S.selKey === s.r.key;
    ctx.strokeStyle = sel ? '#ff3d00' : s.r.id === '未注明' ? '#e8829b' : s.r.st === 'q' ? '#d9a400' : '#00a86b'; ctx.globalAlpha = s.r.inc ? 1 : 0.3;
    ctx.lineWidth = sel ? 4 : 2; ctx.beginPath(); const A = T(s.a), B = T(s.b); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const s of pts) { const P = T(s.p); ctx.fillStyle = S.selKey === s.r.key ? '#ff3d00' : s.r.st === 'x' ? '#b3261e' : '#00a86b'; ctx.fillRect(P[0] - 3, P[1] - 3, 6, 6); }
  if (k * 450 > 7) { ctx.fillStyle = ink; ctx.font = `${Math.max(9, Math.min(13, k * 450))}px sans-serif`; for (const s of segs) if (s.lab && isPt(s.lab.c)) { const P = T(s.lab.c); ctx.fillText(s.r.id, P[0], P[1]); } }
}

// ---------- 导出 Excel（与参考表同格式：拆板明细 + 汇总透视） ----------
$('xlsx').onclick = async () => {
  if (!window.XLSX) { $('status').textContent = 'Excel 组件未加载，请刷新页面重试。'; return; }
  const X = window.XLSX, wb = X.utils.book_new(), P = rules();
  const aoa = [['名称', '类型', '数量', '长度', '宽度', '厚度', '小件', '单重', '总重', '单表面积', '总表面积', '规格', '材质', '状态', '备注', '依据']];
  const fx = [];  // [行号, 列, 公式]
  let curP = '图上';  // 依据：图上（直接对应）/ 推算（按规则推出来，已计入）/ 规则（节点小件按规则估）
  const push = (row, f) => { if (row.length > 1 || row[0] == null) { while (row.length < 15) row.push(null); row[15] = curP; } aoa.push(row); const k = aoa.length; for (const [c, t] of Object.entries(f || {})) fx.push([k, c, t.replace(/#/g, k)]); };
  const plateF = { H: 'F#/1000*E#/1000*D#/1000*7850', I: 'H#*G#*C#', J: 'E#/1000*D#/1000*2', K: 'J#*G#*C#' };
  const inc = S.rows.filter(r => r.inc && r.spec && (r.len || r.colBase));
  let g = null;
  for (const r of inc) {
    if (r.grp !== g) { g = r.grp; push([g]); }
    curP = r.st === 'q' ? '推算' : '图上';
    const sp = r.spec, d = sp.dims, stx = { ok: '已识别', q: '推算', info: '柱脚' }[r.st] || '待确认', tag = `${r.id}*${r.n}`;
    const sc = sumCat(r), base = [sc, r.n, r.len], k0 = aoa.length;
    if (r.st !== 'info') switch (sp.kind) {
      case 'H': push([tag, ...base, d.b, d.tf, 2, null, null, null, null, sp.text, r.mat, stx, r.remark], plateF);
        push([null, ...base, d.h - 2 * d.tf, d.tw, 1, null, null, null, null], plateF); break;
      case 'H2': push([tag, ...base, d.b1, d.t1, 1, null, null, null, null, sp.text, r.mat, stx, r.remark], plateF);
        push([null, ...base, d.b2, d.t2, 1], plateF); push([null, ...base, d.h - d.t1 - d.t2, d.tw, 1], plateF); break;
      case 'T': push([tag, ...base, d.b, d.tf, 1, null, null, null, null, sp.text, r.mat, stx, r.remark], plateF);
        push([null, ...base, d.h - d.tf, d.tw, 1], plateF); break;
      case 'CROSS': push([tag, ...base, d.b, d.tf, 4, null, null, null, null, sp.text, r.mat, stx, r.remark], plateF);
        push([null, ...base, d.h - 2 * d.tf, d.tw, 1], plateF); push([null, ...base, d.h2 - 2 * d.tf - d.tw, d.tw, 1], plateF); break;
      case 'BOX': push([tag, ...base, d.b === d.h ? d.b : `${d.b}*${d.h}`, d.t, 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: `(${d.b}*2+${d.h}*2-4*F#)/1000*F#/1000*D#/1000*7850`, I: 'H#*G#*C#', J: `(${d.b}*2+${d.h}*2)/1000*D#/1000`, K: 'J#*G#*C#' }); break;
      case 'C': case 'Z': push([tag, ...base, `${sp.kind === 'Z' ? 'Z' : 'C'}${d.h}*${d.b}*${d.c}`, d.t, sp.mult || 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: `(${d.h}+${d.b}*2+${d.c}*2-4*F#)/1000*F#/1000*D#/1000*7850`, I: 'H#*G#*C#', J: `(${d.h}+${d.b}*2+${d.c}*2-4*F#)/1000*D#/1000*2`, K: 'J#*G#*C#' }); break;
      case 'L': push([tag, ...base, d.a === d.b ? d.a : `${d.a}*${d.b}`, d.t, sp.mult || 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: `(${d.a}+${d.b}-F#)/1000*F#/1000*D#/1000*7850`, I: 'H#*G#*C#', J: `(${d.a}+${d.b}-F#)/1000*D#/1000*2`, K: 'J#*G#*C#' }); break;
      case 'ROD': if (r.anchor) { push([tag, ...base, d.d, null, sp.mult || 1, null, null, null, null, sp.text, r.mat || r.anchorMat || '', stx, r.remark], { H: '3.14*(E#/2/1000)^2*D#/1000*7850', I: 'H#*G#*C#', K: 'G#*C#' }); break; } // 地脚锚栓：“总表面积”栏给个数
        push([tag, ...base, d.d, null, sp.mult || 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: '3.14*(E#/2/1000)^2*D#/1000*7850', I: 'H#*G#*C#', J: '3.14*E#/1000*D#/1000', K: 'J#*G#*C#' }); break;
      case 'PIPE': push([tag, ...base, d.D, d.t, sp.mult || 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: '3.14*((E#/2/1000)^2-(E#/2/1000-F#/1000)^2)*D#/1000*7850', I: 'H#*G#*C#', J: 'D#/1000*3.14*E#/1000', K: 'J#*G#*C#' }); break;
      case 'BU': d.plates.forEach((q, i) => push(i ? [null, ...base, q.w, q.t, 1] : [tag, ...base, q.w, q.t, 1, null, null, null, null, sp.text, r.mat, stx, r.remark], plateF)); break;
      case 'PL': push([tag, ...base, d.w, d.t, 1, null, null, null, null, sp.text, r.mat, stx, r.remark], plateF); break;
      case 'SUM': push([tag, ...base, sp.text, null, 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: `${sp.wPerM.toFixed(4)}*D#/1000`, I: 'H#*G#*C#', J: `${sp.sPerM.toFixed(4)}*D#/1000`, K: 'J#*G#*C#' }); break;
      case 'CH': case 'I': push([tag, ...base, sp.text, null, sp.mult || 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: `${d.w}*D#/1000`, I: 'H#*G#*C#', J: `${sp.sPerM.toFixed(4)}*D#/1000`, K: 'J#*G#*C#' }); break;
      default: { const m = perM(sp); // 没有专门拆板件写法的截面：按每米单重/展开面积写一行，保证明细合计和页面总重一致
        push([tag, ...base, sp.text, null, sp.mult || 1, null, null, null, null, sp.text, r.mat, stx, r.remark],
        { H: `${(m.w || 0).toFixed(4)}*D#/1000`, I: 'H#*G#*C#', J: `${(m.s || 0).toFixed(4)}*D#/1000`, K: 'J#*G#*C#' }); }
    }
    // “面积”栏口径：个数类（螺栓、栓钉、埋件、连接件、车挡、垫板）填件数，栏杆填米数，花纹板/走道板填铺板面积（单面）
    { const u = areaUnit(sc), k1 = k0 + 1, k2 = aoa.length;
      if (r.st !== 'info' && u !== 'm2' && k2 >= k1) {
        for (let i = fx.length - 1; i >= 0; i--) if (fx[i][0] >= k1 && fx[i][0] <= k2 && (fx[i][1] === 'J' || fx[i][1] === 'K')) fx.splice(i, 1);
        const J = u === 'cnt' ? null : u === 'm' ? 'D#/1000' : sp.plateW ? `${sp.plateW}*D#/1000` : sp.kind === 'PL' ? 'E#/1000*D#/1000' : `${((sp.sPerM || 0) / 2).toFixed(4)}*D#/1000`;
        if (J) fx.push([k1, 'J', J.replace(/#/g, k1)]); fx.push([k1, 'K', (J ? 'J#*C#' : 'C#').replace(/#/g, k1)]); } }
    for (const p of partsFor(r, P)) { const keep = curP, pc = partCat(p, r); // 节点小件并入所属构件的类别（栓钉、锚栓单列）
      if (p.stud) { curP = '规则'; push([null, pc, r.n, r.len, null, null, `=ROUNDDOWN((D#/${p.sp ?? P.sdS}),0)*${p.rows ?? P.sdR}`, null, null, null, null, null, null, '规则', p.rule], { K: 'G#*C#' }); }
      else if (p.bolt) { curP = '规则'; push([r.colBase ? `${r.id}*${r.n}` : null, pc, r.n, p.L, p.d, null, P.bn, null, null, null, null, null, 'Q235B', '规则', '柱脚锚栓'], { H: 'D#/1000*3.14*(E#/2/1000)^2*7850', I: 'H#*G#*C#', K: 'G#*C#' }); }
      else if (p.ratio) { curP = '推算'; push([p.name, pc, 1, null, null, null, 1, +p.kg.toFixed(2), null, +p.m2.toFixed(3), null, null, null, '规则', '按比例估：' + p.rule], { I: 'H#*G#*C#', K: 'J#*G#*C#' }); }
      else { curP = '规则'; push([p.name, pc, r.n, p.L, p.W, p.t, +(p.q / r.n).toFixed(3), null, null, null, null, null, null, '规则', '节点小件按规则估算'], plateF); }
      curP = keep;
    }
  }
  const ws = X.utils.aoa_to_sheet(aoa);
  for (const [k, c, f] of fx) ws[c + k] = { t: 'n', f };
  for (let k = 2; k <= aoa.length; k++) { const c = ws['G' + k]; if (c && typeof c.v === 'string' && c.v.startsWith('=')) ws['G' + k] = { t: 'n', f: c.v.slice(1).replace(/#/g, k) }; }
  ws['!cols'] = [16, 18, 6, 9, 12, 7, 7, 10, 11, 10, 11, 20, 8, 8, 30, 10].map(w => ({ wch: w }));
  // 汇总：按“类型”（和手算稿汇总表同名）透视总重、总表面积；推算项已计入，单列“其中推算”只作说明
  const cats = [...new Set(aoa.slice(1).map(r => r[1]).filter(Boolean))].sort((a, b) => sumRank(a) - sumRank(b) || a.localeCompare(b, 'zh'));
  const n = aoa.length;
  const s2 = [['类型（和手算稿汇总表同名）', '总重(kg)', '总表面积(m²)；螺栓/栓钉/埋件/连接件/车挡/垫板为个数，栏杆为米数，花纹板/走道板为板面积', '面积栏单位', '其中推算(kg)', '其中节点规则件(kg)']];
  const sf = (col, j, v) => ({ t: 'n', f: v ? `SUMIFS(明细!${col}2:${col}${n},明细!B2:B${n},A${j + 2},明细!P2:P${n},"${v}")` : `SUMIFS(明细!${col}2:${col}${n},明细!B2:B${n},A${j + 2})` });
  cats.forEach((c, j) => s2.push([c, sf('I', j), sf('K', j), AREA_UNIT_NAME[areaUnit(c)], sf('I', j, '推算'), sf('I', j, '规则')]));
  const e = cats.length + 1, rowsOf = us => cats.map((c, j) => us.includes(areaUnit(c)) ? 'C' + (j + 2) : '').filter(Boolean), sumOf = us => { const a = rowsOf(us); return { t: 'n', f: a.length ? a.join('+') : '0' }; };
  s2.push(['总计', { t: 'n', f: `SUM(B2:B${e})` }, sumOf(['m2', 'plate']), 'm²（只含面积）', { t: 'n', f: `SUM(E2:E${e})` }, { t: 'n', f: `SUM(F2:F${e})` }]);
  s2.push(['  其中构件展开面积', null, sumOf(['m2']), 'm²']);
  s2.push(['  其中花纹板/走道板铺板面积', null, sumOf(['plate']), 'm²']);
  s2.push(['个数合计（螺栓、栓钉、埋件、连接件、车挡、垫板）', null, sumOf(['cnt']), '个']);
  s2.push(['米数合计（栏杆）', null, sumOf(['m']), 'm']);
  s2.push(['手算稿兼容混合合计（铺板面积+个数+米数直接相加，不含构件展开面积；只用于和合肥手算稿“汇总”末行对数，不是工程量）', null, sumOf(['plate', 'cnt', 'm']), '混合']);
  s2.push([]); s2.push(['注：总重已包含按规则推算的量（推算依据见“提醒”页），“其中推算”只说明这里面有多少是推出来的。']);
  s2.push(['注：“总表面积”栏按手算稿口径：地脚螺栓、栓钉、埋件、连接件、车挡、锚栓垫板填个数；栏杆填米数；花纹钢板、走道板填铺板面积（长×宽，单面）；其余构件填展开面积（两面）。节点板、加劲肋等小件已并入所属构件的类型。']);
  s2.push(['注：手算稿“汇总”表最后一行常把面积、个数、米数直接相加，对应上面“手算稿兼容混合合计”（合肥手算稿主钢构面积栏不填，所以这里不含构件展开面积）；这个数单位不统一，不能当工程量或算平米指标，比面积请看“总计”。连接板/加劲肋等按重量比例估的附件，面积也是按经验系数估的（明细里标“推算”）。']);
  const ws2 = X.utils.aoa_to_sheet(s2); ws2['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 26 }, { wch: 12 }, { wch: 14 }, { wch: 16 }];
  // 提醒：出结果前请先看
  const s0 = [['出结果前请先看：下面是需要核对的地方。总重已经把推算的量全部计入；有不对的地方请告诉我改。'], []];
  if (S.cov) { const c = S.cov, sm = c.summary;
    if (c.bad.length) { s0.push([`✗✗ 图纸全覆盖核对：有 ${c.bad.length} 处图纸可能没读到（${sm.nSheets} 张图框、${sm.nViews} 个图名逐张过了一遍；每张图的去向见“图纸清单”页）`]); for (const t of c.bad) s0.push(['✗ ' + t]); }
    else s0.push([`✓ 图纸全覆盖核对：${sm.nSheets} 张图框、${sm.nViews} 个图名逐张过了一遍，没有发现有构件却没读到的图（每张图的去向见“图纸清单”页）`]);
    for (const t of c.mid) s0.push(['! ' + t]); s0.push([]); }
  if (S.bench) { s0.push([(S.bench.lv === 'bad' ? '✗ ' : S.bench.lv === 'mid' ? '! ' : '★ ') + '平米用钢量：' + benchText(S.bench)]); s0.push([]); }
  if (S.tbd && (S.tbd.yes.length || S.tbd.no.length)) { s0.push([`★ 待确定项（图上没画，按规则估）：共 ${fmt(S.tbd.tw / 1000, 2)} t，已计入总重`]);
    for (const [id, q, w, why] of S.tbd.yes) s0.push(['【待确定·已计入】' + id, q, Math.round(w) + ' kg', why]);
    for (const [id, why] of S.tbd.no) s0.push(['【没计入】' + id, why]);
    s0.push([`其他按规则推算的量共 ${fmt(S.tbd.other / 1000, 2)} t，也已计入，见下面第二部分`]); s0.push([]); }
  const badC = (S.checks || []).filter(([lv]) => lv === 'bad'), midC = (S.checks || []).filter(([lv]) => lv === 'mid');
  if (badC.length || (S.ledger?.bad || []).length) { s0.push(['一、可能漏算或算错的地方']); for (const [, t] of badC) s0.push(['✗ ' + t]); for (const e2 of (S.ledger?.bad || [])) s0.push([`✗ 编号 ${e2.id}（${e2.spec}${e2.name ? ' ' + e2.name : ''}）：${e2.st.slice(2)}，图上标注 ${e2.n} 次`]); s0.push([]); }
  if (S.studNote) { s0.push(['! ' + S.studNote]); s0.push([]); }
  for (const t of S.extraNotes || []) { s0.push(['! ' + t]); s0.push([]); }
  s0.push(['二、按规则推算的量（已计入总量），按重量从大到小']); s0.push(['图名', '编号', '类型', '规格', '数量', '长度(mm)', '重量(kg，含节点件)', '依据']);
  for (const [r, w] of (S.qList || [])) s0.push([r.grp, r.id, sumCat(r), r.specText, r.n, r.len ?? '', Math.round(w), r.remark]);
  if (S.ratioW) s0.push(['连接板/加劲肋（图上没画，按主构件重量比例估）', '', '各构件', '', '', '', Math.round(S.ratioW), `比例 ${P.pa.join('/')} %`]);
  s0.push([]);
  if ((S.notIn || []).length) { s0.push(['三、没有计入的（图上量不到长度、缺规格，或判断为混入的线）']); s0.push(['图名', '编号', '数量', '长度(mm)', '原因']); for (const r of S.notIn) s0.push([r.grp, r.id, r.n, r.len ?? '', !r.spec ? '缺规格' : r.remark]); s0.push([]); }
  if (midC.length) { s0.push(['四、其他提示']); for (const [, t] of midC) s0.push(['! ' + t]); }
  const ws0 = X.utils.aoa_to_sheet(s0); ws0['!cols'] = [36, 14, 14, 20, 8, 10, 16, 80].map(w => ({ wch: w }));
  X.utils.book_append_sheet(wb, ws0, '提醒');
  { const s8 = [['自动修正明细：网站出结果前按通用规则自己改过的行（去重、按标高/同类构件推长度、一张图代表几处乘数量、改归类等）。原值是刚从图上读出来时的，新值是最终算量用的，依据见最后一列；有疑问的改动可在网页清单里改回'], [],
      ['图名', '编号', '改了什么', '原值', '新值', '这一行重量(kg，含节点件)', '最终', '依据']];
    for (const { r, ch } of S.autoFix || []) for (const [k, a, b] of ch) s8.push([r.grp, r.id, k, a, b, Math.round((c => isNaN(c.W) ? 0 : c.W + partsKg(partsFor(r)))(calc(r))), r.inc ? '计入' : '不计', r.remark || '']);
    const lm = S.rows.filter(r => r.leadMiss && r.st === 'x');
    if (lm.length) { s8.push([]); s8.push(['证据不足、没有自动改的（留给人核对）']); for (const r of lm) s8.push([r.grp, r.id, '没改', '', '', '', '不计', r.remark]); }
    if (s8.length === 3) s8.push(['（这次没有自动改动）']);
    const ws8 = X.utils.aoa_to_sheet(s8); ws8['!cols'] = [30, 14, 12, 18, 18, 14, 8, 90].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws8, '自动修正明细'); }
  if (S.cov) { const c = S.cov, LV = { ok: '✓ 已计入', mid: '! 请核对', bad: '✗ 可能漏读', info: '— 不用算' };
    const s7 = [['图纸清单：DWG 里每一张图都列在这里（布局 → 图框 → 图名），写明归类、被哪个算量模块用了、算进多少；“✗ 可能漏读”的同时列在“提醒”页最前面'], []];
    if (c.layouts.length) { s7.push(['布局', '图元数', '状态']); for (const l of c.layouts) s7.push([l.name, l.n, l.st]); s7.push([]); }
    s7.push(['图框', '图号', '图名', '归类', '归类依据', '状态', '计入重量(kg，含节点件)', '计入件数', '判为重复根数', '用在哪（类别 重量）', '图面内容', '说明']);
    for (const sh of c.sheets) { if (!sh.titles.length) { s7.push([`第 ${sh.si + 1} 张`, sh.no, '（没有认出图名）', '', '', LV[sh.lv], '', '', '', '', '', sh.st]); continue; }
      for (const e of sh.titles) s7.push([`第 ${sh.si + 1} 张`, sh.no, e.grp, e.kind, e.by, LV[e.lv], Math.round(e.incW), e.n, e.dup, e.cats.join('；'), e.content, e.st]);
      if (sh.lv === 'mid' && /另有/.test(sh.st)) s7.push([`第 ${sh.si + 1} 张`, sh.no, '（没归到任何图名的部分）', '', '', LV.mid, '', '', '', '', '', sh.st.replace(/^.*?；/, '')]); }
    for (const e of c.views.filter(e => e.sheet < 0)) s7.push(['图框外', '', e.grp, e.kind, e.by, LV[e.lv], Math.round(e.incW), e.n, e.dup, e.cats.join('；'), e.content, e.st]);
    if (c.missFrames.length || c.missIds.length) { s7.push([]); s7.push(['图上出现、清单里一根都没有的编号']); s7.push(['编号', '图上次数', '构件表规格', '出现在']);
      for (const f of c.missFrames) s7.push([f.id, '', '（刚架编号）', [...f.views].join('；')]);
      for (const m of c.missIds) s7.push([m.id, m.n, m.spec, m.views.join('；')]); }
    const ws7 = X.utils.aoa_to_sheet(s7); ws7['!cols'] = [9, 10, 30, 14, 22, 12, 14, 9, 10, 36, 50, 60].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws7, '图纸清单'); }
  X.utils.book_append_sheet(wb, ws2, '汇总');
  X.utils.book_append_sheet(wb, ws, '明细');
  const s3 = [['编号', '规格', '截面类型', '材质', '名称', '备注', '每米单重(kg/m)', '每米展开面积(m²/m)', '图上出现次数']];
  for (const [k, v] of S.R.specMap) { const sp = v[0].spec, m = perM(sp); s3.push([k, sp.text, KIND_NAME[sp.kind] || sp.kind, v[0].mat, v[0].name, v[0].remark, +m.w.toFixed(4), +m.s.toFixed(4), S.R.labelCount[k] || 0]); }
  const ws3 = X.utils.aoa_to_sheet(s3); ws3['!cols'] = [12, 22, 12, 8, 12, 12, 14, 16, 12].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws3, '构件表');
  const s4 = [['自检结果'], ...S.checks.map(([lv, t]) => [(lv === 'ok' ? '✓ ' : lv === 'bad' ? '✗ ' : '! ') + t]), [], ['未计入或推算的行'], ['图名', '编号', '类型', '规格', '数量', '长度(mm)', '状态', '原因']];
  for (const r of S.rows) if (!r.inc || !r.spec || r.st !== 'ok') s4.push([r.grp, r.id, sumCat(r), r.specText, r.n, r.len ?? '', r.inc ? (r.st === 'q' ? '推算（已计入）' : '计入') : '未计入', !r.spec ? '缺规格' : r.remark]);
  s4.push([]); s4.push([`口径：长度=${$('lenMode').selectedOptions[0].text}；面积=${$('areaMode').selectedOptions[0].text}；Z檩系数=${$('zf').value}；ρ=7850，π=3.14`]);
  const ws4 = X.utils.aoa_to_sheet(s4); ws4['!cols'] = [30, 10, 14, 20, 6, 10, 8, 50].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws4, '自检');
  { const L = S.ledger || ledger();
    const s5 = [['一、每个编号的去向（构件表 + 图上出现的所有编号，没有遗漏）'], ['编号', '规格', '名称', '图上标注次数', '状态', '已计入根数', '已计入重量(kg)', '待确认根数', '待确认重量(kg)', '判为重复根数', '没量到长度的根数', '出现的视图', '重复依据']];
    for (const e of L.idRows.sort((a, b) => (b.st.startsWith('✗') - a.st.startsWith('✗')) || a.id.localeCompare(b.id, 'en', { numeric: true }))) s5.push([e.id, e.spec, e.name, e.n, e.st, e.inc, Math.round(e.incW), e.pend, Math.round(e.pendW), e.dup, e.need, [...e.views].join('；'), e.why.slice(0, 3).join('；')]);
    s5.push([]); s5.push(['二、每个视图的去向']); s5.push(['视图', '状态', '计入重量(kg)', '待确认重量(kg)', '判为重复根数', '没量到长度的根数', '无编号线长度(m)', '有编号线长度(m)']);
    for (const v of L.viewRows) s5.push([v.grp, v.st, Math.round(v.incW), Math.round(v.pendW), v.dup, v.need, Math.round(v.unL / 1000), Math.round(v.lab / 1000)]);
    s5.push([]); s5.push(['四、构件类型检查模板（钢结构常见易漏项）']); s5.push(['构件类型', '状态', '图上提到次数', '示例文字']);
    for (const t of L.tpl) s5.push([t.name, t.st, t.seen, t.sample]);
    s5.push([]); s5.push(['三、图中提到但布置图没有数量的构件']);
    for (const m of (S.R.mentions || [])) s5.push([m.name, mentionCovered(m, true) ? '已给建议值（推算待确认）' : mentionCovered(m) ? '已随清单里的同类构件计入或估算' : '✗ 未处理', m.sample, m.title]);
    const ws5 = X.utils.aoa_to_sheet(s5); ws5['!cols'] = [16, 22, 12, 10, 26, 10, 12, 10, 12, 10, 12, 40, 50].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws5, '完整性核对'); }
  { const s6 = [['计算规则版本', RULES_VERSION], ['图纸文件', S.file || ''], ['说明', '同一张图纸、同一个规则版本、同样的参数，每次算出来结果完全一样。结果变了，一定是规则版本或参数变了，见下面的更新记录。'], [], ['本次参数'], ['长度口径', $('lenMode').selectedOptions[0].text], ['面积口径', $('areaMode').selectedOptions[0].text], ['推算项', '全部计入总量（依据见“提醒”页）'], [], ['版本', '日期', '更新内容（会影响结果）']];
    for (const c of CHANGELOG) s6.push(c);
    const ws6 = X.utils.aoa_to_sheet(s6); ws6['!cols'] = [{ wch: 16 }, { wch: 22 }, { wch: 90 }]; X.utils.book_append_sheet(wb, ws6, '版本说明'); }
  const data = X.write(wb, { type: 'array', bookType: 'xlsx' });
  const name = `${S.file || '工程量清单'}-工程量清单.xlsx`;
  const blob = new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  try {
    const dl = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]) : null;
    if (dl) { await dl.save({ filename: name, data: blob }); return; }
  } catch (e) { console.warn(e); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
$('ver').textContent = '· 规则版本 ' + RULES_VERSION;
$('vlist').innerHTML = CHANGELOG.map(c => `<li><b>${c[0]}</b>（${c[1]}）${c[2]}</li>`).join('');
