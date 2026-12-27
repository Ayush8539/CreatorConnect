import { useEffect } from "react";

interface DocumentMetaOptions {
  title: string;
  description?: string;
  imageUrl?: string | null;
}

function setMetaTag(attrName: "name" | "property", attrValue: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

export function useDocumentMeta({ title, description, imageUrl }: DocumentMetaOptions) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title;

    if (description) {
      setMetaTag("name", "description", description);
      setMetaTag("property", "og:description", description);
    }
    setMetaTag("property", "og:title", title);
    if (imageUrl) {
      setMetaTag("property", "og:image", imageUrl);
    }

    return () => {
      document.title = previousTitle;
    };
  }, [title, description, imageUrl]);
}
