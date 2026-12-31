import { describe, expect, it } from 'vitest';
import { analyzeJson, filterJsonText, stripComments, uncomment } from '../shared/json';

describe('JSON 工具（旧版工作流与定位修复）', () => {
  it('uncomment 保持原字符串长度，错误行列映射回原文', () => {
    const source = '{\n  // 注释内容\n  "a": 1,\n  "b":\n}';
    const cleaned = uncomment(source);
    expect(cleaned).toHaveLength(source.length);
    const diag = analyzeJson(source, false);
    expect(diag.ok).toBe(false);
    // 错误发生在第 5 行的 “}”，offset 必须指向原文的 “}” 而不受上方注释清洗影响
    expect(diag.offset).toBe(source.indexOf('}'));
    expect(diag.line).toBe(5);
    expect(diag.column).toBe(1);
    expect(diag.reason).toBe('冒号后缺少属性值');
  });

  it('未闭合块注释报错定位到起始行列而非第 1 行', () => {
    const source = '{\n  "a": 1\n}\n\n/* 未闭合';
    const diag = analyzeJson(source, false);
    expect(diag.ok).toBe(false);
    expect(diag.line).toBe(5);
    expect(diag.column).toBe(1);
  });

  it('stripComments 只去注释、保留尾逗号与字符串内容', () => {
    const source = '{\n  "url": "https://a//b", // 行注释\n  /* 多\n     行 */ "list": [1, 2,],\n}';
    const stripped = stripComments(source);
    expect(stripped).not.toContain('行注释');
    expect(stripped).not.toContain('多');
    expect(stripped).toContain('"https://a//b"');
    expect(stripped).toContain('[1, 2,]');
    expect(() => stripComments('{"a":1 /* bad')).toThrow(/第 1 行存在未闭合的块注释/);
  });

  it('底部 this 路径过滤兼容旧版表达式与点号写法', () => {
    const source = '{"items":[{"name":"A"},{"name":"B"}],"a.b":{"x":7}}';
    expect(filterJsonText(source, '["a.b"].x')).toBe('7');
    expect(filterJsonText(source, '.items[1].name')).toBe('"B"');
    expect(filterJsonText(source, 'items[0]')).toContain('"name": "A"');
    expect(filterJsonText(source, 'this.items[1].name')).toBe('"B"');
    expect(filterJsonText(source, '.missing.key')).toBe('// undefined');
    expect(filterJsonText(source, '.items[')).toMatch(/^\/\/ /);
  });
});
