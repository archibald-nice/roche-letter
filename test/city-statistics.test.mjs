import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCityStatistics } from '../scripts/city-statistics.mjs';
import boundaries from '../assets/country-boundaries.json' with { type: 'json' };
import { indexRegionLocations } from '../src/regions.ts';

const shenzhen = { url: 'https://tjj.sz.gov.cn/zwgk/zfxxgkml/tjsj/tjfx/index.html' };
const guangzhou = { url: 'https://tjj.gz.gov.cn/stats_newtjyw/sjjd/' };
const wuhan = { url: 'https://tjj.wuhan.gov.cn/zfxxgk/fdzdgknr/tjsj/' };
const hangzhou = {
  url: 'https://tjj.hangzhou.gov.cn/api-gateway/jpaas-publish-server/front/page/build/unit?parseType=bulidstatic&webId=3148&tplSetId=rFyaTxeaOqPZC5g5yj16X&pageType=column&tagId=%E5%88%97%E8%A1%A8&editType=null&pageId=1229279240',
};

function viewedRecord({ title, url, publishedAt, locations: [{ label, relation }] }) {
  return { title, url, publishedAt, label, relation };
}

test('Shenzhen takes its issue day from inside the linked row and locates the covered city', () => {
  const html = `<ul><li>
    <a href="https://tjj.sz.gov.cn/zwgk/zfxxgkml/tjsj/tjfx/content/post_13078067.html" title=" 2026年1—10月深圳经济运行情况" targer="_blank">
      <p class="article-title">2026年1—10月深圳经济运行情况</p>
      <p class="article-time">2026-11-25</p>
    </a>
  </li><li>
    <a href="content/post_12624244.html">
      <p class="article-title">2025年深圳经济运行情况</p>
      <p class="article-time">2026-01-30</p>
    </a>
  </li></ul>`;
  const records = parseCityStatistics(html, shenzhen);
  assert.deepEqual(records.map(viewedRecord), [{
    title: '深圳市经济运行简报｜2026年1—10月',
    url: 'https://tjj.sz.gov.cn/zwgk/zfxxgkml/tjsj/tjfx/content/post_13078067.html',
    publishedAt: '2026-11-25', label: '深圳市', relation: 'subject',
  }, {
    title: '深圳市经济运行简报｜2025年',
    url: 'https://tjj.sz.gov.cn/zwgk/zfxxgkml/tjsj/tjfx/content/post_12624244.html',
    publishedAt: '2026-01-30', label: '深圳市', relation: 'subject',
  }]);
  assert.ok(records[0].facts.includes('来源：深圳市统计局网站'));
  assert.ok(records[0].facts.some(fact => fact.includes('仅供非商业展示')));
  const [record] = records;
  const event = { id: 'shenzhen-bulletin', locations: record.locations };
  assert.ok(indexRegionLocations([event], boundaries.regions.find(region => region.id === 'CHN')).has(event.id));
  assert.equal(indexRegionLocations([event], boundaries.regions.find(region => region.id === 'HKG')).size, 0);
});

test('Guangzhou keeps official HTTPS links and rejects headlines about another city or district', () => {
  const html = `<ul>
    <li><a href="http://tjj.gz.gov.cn/stats_newtjyw/sjjd/content/post_11113792.html">2026年1—10月广州经济运行情况</a><span>2026-11-25</span></li>
    <li><a href="content/post_11068392.html">2026年前三季度深圳经济运行情况</a><span>2026-10-26</span></li>
    <li><a href="content/post_11011965.html">2026年1—8月广州市番禺区经济运行情况</a><span>2026-09-22</span></li>
    <li><a href="https://example.org/stats_newtjyw/sjjd/content/post_10971444.html">2026年1—7月广州经济运行情况</a><span>2026-08-24</span></li>
    <li><a href="../tjxx/content/post_10914237.html">2026年上半年广州经济运行情况</a><span>2026-07-24</span></li>
  </ul>`;
  assert.deepEqual(parseCityStatistics(html, guangzhou).map(viewedRecord), [{
    title: '广州市经济运行简报｜2026年1—10月',
    url: 'https://tjj.gz.gov.cn/stats_newtjyw/sjjd/content/post_11113792.html',
    publishedAt: '2026-11-25', label: '广州市', relation: 'subject',
  }]);
});

test('Wuhan keeps distinct coverage periods issued together and ignores URL dates or ambiguous issue dates', () => {
  const html = `<ul>
    <li><A href="./202611/t20261124_2884041.shtml">2026年1-10月武汉市国民经济主要指标</A><div class="time">2026-11-24</div></li>
    <li><A href="./202611/t20261124_2884015.shtml">2026年1-9月武汉市国民经济主要指标</A><div class="time">2026-11-24</div></li>
    <li><A href="./202609/t20260924_2853807.shtml">2026年1-8月武汉市国民经济主要指标</A></li>
    <li><div class="time">2026-09-24</div></li>
    <li><A href="./202608/t20260824_2837744.shtml">2026年1-7月武汉市国民经济主要指标</A><div class="time">2026-08-24 09:25:30</div></li>
    <li><A href="./202608/t20260810_2831961.shtml">2026年1-6月武汉市国民经济主要指标</A><div class="time">2026-08</div></li>
    <li><A href="./202606/t20260624_2780851.shtml">2026年1-5月武汉市国民经济主要指标</A><div class="time">2026-06-31</div></li>
    <li><A href="./202605/t20260526_2769354.shtml">2026年1-4月武汉市国民经济主要指标</A><div class="time">2026-05-26</div><div class="time">2026-05-29</div></li>
    <li><A href="./202604/t20260428_2758427.shtml">2026年1-3月武汉市国民经济主要指标</A><div class="time">2026-04-29</div></li>
  </ul>`;
  assert.deepEqual(parseCityStatistics(html, wuhan).map(viewedRecord), [
    {
      title: '武汉市主要经济指标｜2026年1—10月',
      url: 'https://tjj.wuhan.gov.cn/zfxxgk/fdzdgknr/tjsj/202611/t20261124_2884041.shtml',
      publishedAt: '2026-11-24', label: '武汉市', relation: 'subject',
    },
    {
      title: '武汉市主要经济指标｜2026年1—9月',
      url: 'https://tjj.wuhan.gov.cn/zfxxgk/fdzdgknr/tjsj/202611/t20261124_2884015.shtml',
      publishedAt: '2026-11-24', label: '武汉市', relation: 'subject',
    },
    {
      title: '武汉市主要经济指标｜2026年1—3月',
      url: 'https://tjj.wuhan.gov.cn/zfxxgk/fdzdgknr/tjsj/202604/t20260428_2758427.shtml',
      publishedAt: '2026-04-29', label: '武汉市', relation: 'subject',
    },
  ]);
});

test('Hangzhou unwraps the official list response and retains only whole-city economy bulletins', () => {
  const listed = (title, id, day) => `<li style="line-height:35px;">
    <div><img class="list-item--img"><a title="${title}" href="/col/col1229279240/art/2026/art_${id}.html" class="bt_link" target="_blank">${title}</a></div>
    <span class="bt_time" style="float:right;">${day}</span>
  </li>`;
  const payload = JSON.stringify({ data: { html:
    listed('2026年1-10月全市出口增长15.1%', '038b0295e6be4f5d8bb3f8d29f45c645', '2026-11-25') +
    listed('2026年1-10月杭州经济运行情况', '4888d7eeb14c44a8af7229dbae950113', '2026-11-23') +
    listed('2026年前三季度杭州经济运行情况', 'b424ba72674248a88ffcdd0551b8e469', '2026-10-27'),
  } });
  assert.deepEqual(parseCityStatistics(payload, hangzhou).map(viewedRecord), [
    {
      title: '杭州市经济运行简报｜2026年1—10月',
      url: 'https://tjj.hangzhou.gov.cn/col/col1229279240/art/2026/art_4888d7eeb14c44a8af7229dbae950113.html',
      publishedAt: '2026-11-23', label: '杭州市', relation: 'subject',
    },
    {
      title: '杭州市经济运行简报｜2026年前三季度',
      url: 'https://tjj.hangzhou.gov.cn/col/col1229279240/art/2026/art_b424ba72674248a88ffcdd0551b8e469.html',
      publishedAt: '2026-10-27', label: '杭州市', relation: 'subject',
    },
  ]);
});
