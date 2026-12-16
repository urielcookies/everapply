export const SITE_URL = 'https://everapply.everscode.com'

interface PageSeo {
  title: string
  description: string
  path: string
}

export function pageHead({ title, description, path }: PageSeo) {
  const url = `${SITE_URL}${path}`

  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}
