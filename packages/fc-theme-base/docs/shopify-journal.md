# Journal

The Journal is the store's blog. Its page lists the articles (`templates/blog.json`), and each article has its own page
(`templates/article.json`).

## Article page

The Blog post section (`main-article`) holds the article's own blocks, which merchants can reorder:

- **Title** (`_article-title`): the breadcrumbs, the article's first tag, the title, then the author, date and reading
  time. Breadcrumbs read Home, the Journal, the first tag, then the article, and the tag links to its page of the
  Journal. Show author and Show date turn those on and off. Reading time counts 200 words a minute, rounded up.
- **Featured image** (`_article-image`): the article's image from admin, cropped to the hero's shape. It renders
  through `image_tag`, so a focal point set on the image in admin decides the crop.
- **Share** (`_article-share`): a share button with its own label.
- **Content** (`_article-content`): the article's text in the reading column.

Merchants can add any public block between them, such as a button, an image, text or a product card. Those blocks and
app blocks sit in the reading column with the content. Under the blocks come a link back to the Journal then, when the
blog allows comments, the comments and the form to leave one.

The article's title, tags, author, image and text all come from the blog post in admin; the blocks' paragraph settings
say so.

Three sections follow the article on the template:

- **Page links**: From Fencing Club, with cards for contact, how the shop operates, all gear and starter kits.
- **Category links**: Shop by category, a link to each main collection, named by the collection's title.
- **Related articles** (`related-articles`): more to read.

Page links and Category links are general sections, described in [theme blocks](theme-blocks.md); one right after the
other reads as one band. Related articles is for article templates only. It shows the latest articles in the blog, or
the latest that share one of the article's tags, and leaves out the article itself. Its heading (Keep reading on the
store) and how many it shows are settings, and each card links its title and a Read more. With nothing to show the
section is left out, except in the theme editor, where a line says so.
