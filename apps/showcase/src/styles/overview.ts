import { Style, When } from "@pleat/core";
import { cssClass } from "@pleat/ui";

export const grid = cssClass(
  Style.make({
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
    gap: "8px 24px",
  }),
);
export const heading = cssClass(Style.make({ marginTop: "20px" }));
export const storyLink = cssClass(
  Style.make({ color: "inherit", textDecoration: "none" }).pipe(
    Style.when(When.hover, { color: "#e8e5dd" }),
  ),
);
