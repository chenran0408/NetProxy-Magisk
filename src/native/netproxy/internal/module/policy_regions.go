package module

import "regexp"

// policyRegion 描述一个可自动生成的地区出口。
// Label 同时用于组名与界面展示，Include 匹配内核展开后的「订阅/节点」标签，
// 只依赖地区别名，与当前节点清单无关，因此订阅增删节点都不需要重算。
type policyRegion struct {
	Label   string
	Include string
}

// policyRegions 与 Android 侧 PolicyRegionPreset 一一对应，顺序即界面展示顺序。
var policyRegions = []policyRegion{
	{Label: "香港", Include: `(?i)^[^/]+/(?:(?:.*(?:🇭🇰|香港|港区|港區|hong[ _-]?kong))|(?:.*[^a-z])?HK(?:[0-9 _-]|$))`},
	{Label: "澳门", Include: `(?i)^[^/]+/(?:(?:.*(?:🇲🇴|澳门|澳門|macau|macao))|(?:.*[^a-z])?MO(?:[0-9 _-]|$))`},
	{Label: "台湾", Include: `(?i)^[^/]+/(?:(?:.*(?:🇹🇼|台湾|臺灣|台灣|台北|taiwan))|(?:.*[^a-z])?TW(?:[0-9 _-]|$))`},
	{Label: "日本", Include: `(?i)^[^/]+/(?:(?:.*(?:🇯🇵|日本|东京|東京|大阪|japan))|(?:.*[^a-z])?JP(?:[0-9 _-]|$))`},
	{Label: "韩国", Include: `(?i)^[^/]+/(?:(?:.*(?:🇰🇷|韩国|韓國|首尔|首爾|korea))|(?:.*[^a-z])?KR(?:[0-9 _-]|$))`},
	{Label: "新加坡", Include: `(?i)^[^/]+/(?:(?:.*(?:🇸🇬|新加坡|狮城|獅城|singapore))|(?:.*[^a-z])?SG(?:[0-9 _-]|$))`},
	{Label: "马来西亚", Include: `(?i)^[^/]+/(?:(?:.*(?:🇲🇾|马来西亚|馬來西亞|吉隆坡|malaysia))|(?:.*[^a-z])?MY(?:[0-9 _-]|$))`},
	{Label: "泰国", Include: `(?i)^[^/]+/(?:(?:.*(?:🇹🇭|泰国|泰國|曼谷|thailand))|(?:.*[^a-z])?TH(?:[0-9 _-]|$))`},
	{Label: "越南", Include: `(?i)^[^/]+/(?:(?:.*(?:🇻🇳|越南|河内|河內|胡志明|vietnam))|(?:.*[^a-z])?VN(?:[0-9 _-]|$))`},
	{Label: "印尼", Include: `(?i)^[^/]+/(?:(?:.*(?:🇮🇩|印尼|印度尼西亚|印度尼西亞|雅加达|雅加達|indonesia))|(?:.*[^a-z])?ID(?:[0-9 _-]|$))`},
	{Label: "菲律宾", Include: `(?i)^[^/]+/(?:.*(?:🇵🇭|菲律宾|菲律賓|马尼拉|馬尼拉|philippines))`},
	{Label: "柬埔寨", Include: `(?i)^[^/]+/(?:(?:.*(?:🇰🇭|柬埔寨|金边|金邊|cambodia))|(?:.*[^a-z])?KH(?:[0-9 _-]|$))`},
	{Label: "印度", Include: `(?i)^[^/]+/(?:(?:.*(?:🇮🇳|印度(?:[^尼]|$)|india))|(?:.*[^a-z])?IN(?:[0-9 _-]|$))`},
	{Label: "阿联酋", Include: `(?i)^[^/]+/(?:(?:.*(?:🇦🇪|阿联酋|阿聯酋|迪拜|阿布扎比|uae|emirates|dubai))|(?:.*[^a-z])?AE(?:[0-9 _-]|$))`},
	{Label: "以色列", Include: `(?i)^[^/]+/(?:(?:.*(?:🇮🇱|以色列|特拉维夫|israel))|(?:.*[^a-z])?IL(?:[0-9 _-]|$))`},
	{Label: "沙特", Include: `(?i)^[^/]+/(?:(?:.*(?:🇸🇦|沙特|沙乌地|利雅得|saudi))|(?:.*[^a-z])?SA(?:[0-9 _-]|$))`},
	{Label: "土耳其", Include: `(?i)^[^/]+/(?:(?:.*(?:🇹🇷|土耳其|turkey))|(?:.*[^a-z])?TR(?:[0-9 _-]|$))`},
	{Label: "英国", Include: `(?i)^[^/]+/(?:(?:.*(?:🇬🇧|英国|英國|伦敦|倫敦|united[ _-]?kingdom))|(?:.*[^a-z])?(?:GB|UK)(?:[0-9 _-]|$))`},
	{Label: "德国", Include: `(?i)^[^/]+/(?:(?:.*(?:🇩🇪|德国|德國|法兰克福|法蘭克福|germany))|(?:.*[^a-z])?DE(?:[0-9 _-]|$))`},
	{Label: "法国", Include: `(?i)^[^/]+/(?:(?:.*(?:🇫🇷|法国|法國|巴黎|france))|(?:.*[^a-z])?FR(?:[0-9 _-]|$))`},
	{Label: "荷兰", Include: `(?i)^[^/]+/(?:(?:.*(?:🇳🇱|荷兰|荷蘭|阿姆斯特丹|netherlands))|(?:.*[^a-z])?NL(?:[0-9 _-]|$))`},
	{Label: "西班牙", Include: `(?i)^[^/]+/(?:(?:.*(?:🇪🇸|西班牙|马德里|馬德里|spain))|(?:.*[^a-z])?ES(?:[0-9 _-]|$))`},
	{Label: "意大利", Include: `(?i)^[^/]+/(?:(?:.*(?:🇮🇹|意大利|米兰|米蘭|罗马|羅馬|italy))|(?:.*[^a-z])?IT(?:[0-9 _-]|$))`},
	{Label: "瑞士", Include: `(?i)^[^/]+/(?:(?:.*(?:🇨🇭|瑞士|苏黎世|蘇黎世|switzerland))|(?:.*[^a-z])?CH(?:[0-9 _-]|$))`},
	{Label: "瑞典", Include: `(?i)^[^/]+/(?:(?:.*(?:🇸🇪|瑞典|斯德哥尔摩|sweden))|(?:.*[^a-z])?SE(?:[0-9 _-]|$))`},
	{Label: "挪威", Include: `(?i)^[^/]+/(?:.*(?:🇳🇴|挪威|奥斯陆|norway))`},
	{Label: "丹麦", Include: `(?i)^[^/]+/(?:(?:.*(?:🇩🇰|丹麦|丹麥|哥本哈根|denmark))|(?:.*[^a-z])?DK(?:[0-9 _-]|$))`},
	{Label: "芬兰", Include: `(?i)^[^/]+/(?:(?:.*(?:🇫🇮|芬兰|芬蘭|赫尔辛基|finland))|(?:.*[^a-z])?FI(?:[0-9 _-]|$))`},
	{Label: "波兰", Include: `(?i)^[^/]+/(?:(?:.*(?:🇵🇱|波兰|波蘭|华沙|poland))|(?:.*[^a-z])?PL(?:[0-9 _-]|$))`},
	{Label: "爱尔兰", Include: `(?i)^[^/]+/(?:(?:.*(?:🇮🇪|爱尔兰|愛爾蘭|都柏林|ireland))|(?:.*[^a-z])?IE(?:[0-9 _-]|$))`},
	{Label: "奥地利", Include: `(?i)^[^/]+/(?:(?:.*(?:🇦🇹|奥地利|奧地利|维也纳|維也納|austria))|(?:.*[^a-z])?AT(?:[0-9 _-]|$))`},
	{Label: "比利时", Include: `(?i)^[^/]+/(?:(?:.*(?:🇧🇪|比利时|比利時|布鲁塞尔|brussels|belgium))|(?:.*[^a-z])?BE(?:[0-9 _-]|$))`},
	{Label: "葡萄牙", Include: `(?i)^[^/]+/(?:(?:.*(?:🇵🇹|葡萄牙|里斯本|portugal))|(?:.*[^a-z])?PT(?:[0-9 _-]|$))`},
	{Label: "捷克", Include: `(?i)^[^/]+/(?:(?:.*(?:🇨🇿|捷克|布拉格|czech))|(?:.*[^a-z])?CZ(?:[0-9 _-]|$))`},
	{Label: "乌克兰", Include: `(?i)^[^/]+/(?:(?:.*(?:🇺🇦|乌克兰|烏克蘭|基辅|基輔|ukraine))|(?:.*[^a-z])?UA(?:[0-9 _-]|$))`},
	{Label: "俄罗斯", Include: `(?i)^[^/]+/(?:(?:.*(?:🇷🇺|俄罗斯|俄羅斯|莫斯科|russia))|(?:.*[^a-z])?RU(?:[0-9 _-]|$))`},
	{Label: "美国", Include: `(?i)^[^/]+/(?:(?:.*(?:🇺🇸|美国|美國|洛杉矶|洛杉磯|圣何塞|united[ _-]?states))|(?:.*[^a-z])?(?:US|USA)(?:[0-9 _-]|$))`},
	{Label: "加拿大", Include: `(?i)^[^/]+/(?:(?:.*(?:🇨🇦|加拿大|多伦多|多倫多|canada))|(?:.*[^a-z])?CA(?:[0-9 _-]|$))`},
	{Label: "墨西哥", Include: `(?i)^[^/]+/(?:(?:.*(?:🇲🇽|墨西哥|mexico))|(?:.*[^a-z])?MX(?:[0-9 _-]|$))`},
	{Label: "巴西", Include: `(?i)^[^/]+/(?:(?:.*(?:🇧🇷|巴西|圣保罗|聖保羅|brazil))|(?:.*[^a-z])?BR(?:[0-9 _-]|$))`},
	{Label: "阿根廷", Include: `(?i)^[^/]+/(?:(?:.*(?:🇦🇷|阿根廷|布宜诺斯艾利斯|argentina))|(?:.*[^a-z])?AR(?:[0-9 _-]|$))`},
	{Label: "智利", Include: `(?i)^[^/]+/(?:(?:.*(?:🇨🇱|智利|chile))|(?:.*[^a-z])?CL(?:[0-9 _-]|$))`},
	{Label: "澳大利亚", Include: `(?i)^[^/]+/(?:(?:.*(?:🇦🇺|澳大利亚|澳大利亞|悉尼|雪梨|australia))|(?:.*[^a-z])?AU(?:[0-9 _-]|$))`},
	{Label: "新西兰", Include: `(?i)^[^/]+/(?:(?:.*(?:🇳🇿|新西兰|新西蘭|奥克兰|奧克蘭|new[ _-]?zealand))|(?:.*[^a-z])?NZ(?:[0-9 _-]|$))`},
	{Label: "南非", Include: `(?i)^[^/]+/(?:(?:.*(?:🇿🇦|南非|约翰内斯堡|約翰尼斯堡|south[ _-]?africa))|(?:.*[^a-z])?ZA(?:[0-9 _-]|$))`},
	{Label: "埃及", Include: `(?i)^[^/]+/(?:(?:.*(?:🇪🇬|埃及|开罗|開羅|egypt))|(?:.*[^a-z])?EG(?:[0-9 _-]|$))`},
}

// policyRegionPrefix 是系统地区组 tag 的前缀，用于把它们和用户自建组区分开。
const policyRegionPrefix = "地区 · "

func policyRegionTag(label string) string { return policyRegionPrefix + label }

var policyRegionRegexps = func() map[string]*regexp.Regexp {
	result := make(map[string]*regexp.Regexp, len(policyRegions))
	for _, region := range policyRegions {
		compiled, err := regexp.Compile(region.Include)
		if err != nil {
			continue
		}
		result[region.Label] = compiled
	}
	return result
}()

// matchPolicyRegion 返回节点标签命中的地区名；同时命中多个时取表里靠前的，保证结果稳定。
func matchPolicyRegion(memberTag string) string {
	for _, region := range policyRegions {
		if re := policyRegionRegexps[region.Label]; re != nil && re.MatchString(memberTag) {
			return region.Label
		}
	}
	return ""
}
