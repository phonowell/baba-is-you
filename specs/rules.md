# 规则解析与冲突

本页约定从句子识别到规则生效的边界。词类与语法声明集中在 `src/logic/types.ts`，拼字词典见 `src/logic/letter-words.ts`。

### RULE-001 词类取决于语法位置

属性词可作为 IS 的结果，不能单独充当名词主语或 HAS 的目标。主语前加 NOT 不会改变其词类。条件参数也要按条件类型检查，FEELING 可接属性，FACING 可接方向，普通名词条件不能接属性。

验收：`src/logic/rules-basic.test.ts` `src/logic/rules-conditions.test.ts` 对照 property object after IS、property object after HAS、property parameter for FEELING 和 direction parameter for FACING。

### RULE-002 连接与句子边界

主语和宾语各有多个有效并列项时，收集两侧的全部组合。宾语末尾孤立的 AND 不抹去此前有效项，解析下一句 IS 时不继承上一句的谓语列表。

验收：`src/logic/rules-basic.test.ts` `src/logic/rules-conditions.test.ts` 核对 cross product、AND tail is dangling 和 does not carry predicate list 三组场景。

### RULE-003 否定范围

条件词前的 NOT 否定条件本身，条件词后的 NOT 仅否定其参数。连续两次否定 LONELY 恢复肯定语义。对属性的否定限制该属性，不应赋予其他所有属性。

验收：`src/logic/rules-conditions.test.ts` `src/logic/step-rule-timing.test.ts` 查看 binds NOT before、binds NOT after、NOT NOT LONELY 和 NOT property as exclusion。

### RULE-004 互斥规则及来源标记

同一主语的否定谓语可否决对应肯定规则。恒等转换保留并阻止冲突的其他转换。失效规则不进入生效规则分组，若某文本同时参与有效句子，不得仅因另一句失效就将其标为失效。

验收：`src/logic/rules-override.test.ts` `src/logic/resolve.test.ts` 核对 same-subject、x-is-x、active buckets、cells shared 和 identity rule vetoes。

### RULE-005 拼字的方向与来源

拼字沿自身方向连续读取。间隙、孤立字母和缺尾的词不能补成完整词。重叠的有效词可同时存在，堆叠格中未参与拼写的字母不获得来源标记。

验收：`src/logic/rules-letters.test.ts` 查看 across a gap、own direction、whole dictionary word、overlapping words 和 stacked letter。

### RULE-006 WORD 自引用

实体不能只依靠自身拼出的 WORD 规则维持文字资格。独立文本仍能构成该规则时保留资格，移走唯一独立来源后应重新计算。

验收：`src/logic/rules-word.test.ts` 对照 word-object itself collapses、text_x formation 和 pushing the subject card off。

## 未决项

上述样例没有穷举多层条件否定、多个 WORD 循环和重叠拼字同时发生时的组合。遇到新冲突需分别核对生效规则、来源标记及推进结果，不能仅凭界面上的规则列表判定。
