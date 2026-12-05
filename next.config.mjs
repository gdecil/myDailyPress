/** @type {import('next').NextConfig} */
const nextConfig = {
  // rss-parser e article-extractor usano moduli Node: non bundle-izzarli
  serverExternalPackages: ["rss-parser", "@extractus/article-extractor"],
};

export default nextConfig;
