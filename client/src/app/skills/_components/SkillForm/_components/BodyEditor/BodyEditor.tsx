/* BodyEditor — markdown textarea with line numbers and coloured headings. The
   coloured copy sets the size; a transparent textarea on top takes the input. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import { approxTokens, isHeading } from "./helpers";
import { s } from "./styles";

export function BodyEditor({
  value,
  onChange,
  fileName,
  unsaved,
}: {
  value: string;
  onChange: (value: string) => void;
  fileName: string;
  unsaved: boolean;
}) {
  const t = useTranslations("skills");
  const lines = value.split("\n");
  return (
    <div style={s.wrap}>
      <div style={s.head}>
        <Icon.FileText size={13} />
        <span className="mono">{fileName}</span>
        {unsaved && <Badge>{t("form.unsaved")}</Badge>}
        <span style={s.tokens}>{t("form.tokens", { count: approxTokens(value) })}</span>
      </div>
      <div style={s.scroll}>
        <div style={s.stack}>
          <div className="mono" style={s.highlight} aria-hidden>
            {lines.map((line, i) => (
              <div key={i} style={isHeading(line) ? s.headingLine : s.line}>
                <span style={s.number} data-testid="line-number">
                  {i + 1}
                </span>
                {line}
              </div>
            ))}
          </div>
          <textarea
            aria-label={t("form.body")}
            className="mono"
            style={s.input}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
          />
        </div>
      </div>
    </div>
  );
}
