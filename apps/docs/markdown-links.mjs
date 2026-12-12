const docs = new URL('./src/content/docs/', import.meta.url);
const generatedApi = new URL('api/', docs);

// Keep relative Markdown links usable in the repository. On Pages a file
// such as guides/migrations.md lives under /wp-typia/guides/migrations/.
export function docsLinks(base) {
  return ({ fileURL }) => {
    if (
      !fileURL?.href.startsWith(docs.href) ||
      fileURL.href.startsWith(generatedApi.href)
    ) {
      return;
    }
    function rewrite(node) {
      if (!/^\.{1,2}\//u.test(node.url)) return;
      const target = new URL(node.url, fileURL);
      if (
        !target.href.startsWith(docs.href) ||
        !target.pathname.endsWith('.md')
      ) {
        return;
      }
      const page = target.pathname.slice(docs.pathname.length, -3);
      const route = page.replace(/(^|\/)index$/u, '');
      const suffix = target.search + target.hash;
      return {
        ...node,
        url: route ? `${base}/${route}/${suffix}` : `${base}/${suffix}`,
      };
    }
    return { name: 'wp-typia-doc-links', link: rewrite, definition: rewrite };
  };
}
