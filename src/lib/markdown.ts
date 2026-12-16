import { remark } from 'remark';
import html from 'remark-html';

export async function renderMarkdown(markdown: string) {
  return (await remark().use(html, { sanitize: true }).process(markdown)).toString();
}
