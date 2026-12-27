/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { render } from "@react-email/render"
import type { CSSProperties } from "react"
import { Body, Button, Column, Container, Head, Heading, Html, Link, Preview, Row, Text } from "react-email"
import type { Plugin } from "vite"

// Compile the layout once in Node. Only the resulting Liquid template goes into the Worker.
const ink = "#171717"
const muted = "#616161"
const rule = "1px solid #e3e3e3"
const small = { fontSize: 13, lineHeight: "19px", color: muted, margin: 0 }
const cell: CSSProperties = {
  verticalAlign: "middle",
  borderTop: rule,
  padding: "10px 0",
  fontSize: 14,
  lineHeight: "20px"
}
const responsive = `
@media only screen and (max-width: 540px) {
  .outer { padding:20px 14px !important }
  .hero { padding:19px 20px 21px !important }
  .details { padding:20px 20px 22px !important }
  .heading { font-size:24px !important; line-height:31px !important }
  .space { margin-top:21px !important }
  .footer { padding:14px 20px 18px !important }
  .action { display:block !important; padding-left:0 !important; padding-right:0 !important }
}
@media only screen and (max-width: 359px) {
  .delivery { display:flex !important; flex-direction:column !important }
  .preferences { order:1; align-self:flex-start; padding:9px 0 5px 25px !important }
  .heading { font-size:22px !important }
  .brand { width:110px !important; font-size:16px !important }
}`

// Decorative only. Clients that strip SVG still show the severity and schedule in text.
function ReportIcon({ type }: { type: "error" | "warning" | "email" }) {
  const color = { error: "#e2221a", warning: "#e87518", email: "#545454" }[type]
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ verticalAlign: "-3px", marginRight: type === "email" ? 9 : 7 }}
    >
      {type === "email" ? (
        <path d="M10.25 14.25h-5.25c-1.79 0-3.25-1.46-3.25-3.25v-5.25 M4.25 5v5.25c0 .82 .67 1.5 1.5 1.5h7c.83 0 1.5-.68 1.5-1.5v-5.25m-10 0v-.75c0-.84 .67-1.5 1.5-1.5h7c.83 0 1.5 .66 1.5 1.5v.75m-10 0 4.25 2.55c.5 .29 1.05 .29 1.5 0l4.25-2.55" />
      ) : (
        <>
          {type === "error" ? (
            <circle cx="8" cy="8" r="6.25" />
          ) : (
            <path d="M6.038 3.024c.86-1.53 3.064-1.53 3.924 0l3.874 6.898c.842 1.5-.242 3.351-1.962 3.351h-7.748c-1.72 0-2.804-1.851-1.962-3.351z" />
          )}
          <path d="M8 8.246v-3.496" />
          <circle cx="8" cy="11" r="1" fill={color} stroke="none" />
        </>
      )}
    </svg>
  )
}

function ReportHeader() {
  return (
    <>
      <Row style={{ tableLayout: "fixed", marginBottom: 16 }}>
        <Column
          className="brand"
          style={{ width: 134, fontSize: 18, lineHeight: "25px", fontWeight: 700, color: "#090909" }}
        >
          Structured Data
        </Column>
        <Column
          align="right"
          style={{ color: muted, wordBreak: "break-word", overflowWrap: "anywhere", fontSize: 14, lineHeight: "20px" }}
        >
          {"{{ store }}"}
        </Column>
      </Row>
      <Row>
        <Column
          className="hero"
          style={{ backgroundColor: "#090909", borderRadius: "18px 18px 0 0", padding: "23px 30px 24px" }}
        >
          <Row style={{ color: "#cfcfcf", lineHeight: "17px" }}>
            <Column style={{ fontSize: 11, fontWeight: 600, letterSpacing: "1.1px" }}>STRUCTURED DATA</Column>
            <Column align="right" style={{ fontSize: 12 }}>
              {"{{ date }}"}
            </Column>
          </Row>
          <Heading
            className="heading"
            style={{ fontSize: 29, lineHeight: "36px", letterSpacing: "-0.45px", color: "#ffffff", margin: "5px 0" }}
          >
            {"{{ heading }}"}
          </Heading>
          <Text style={{ fontSize: 14, lineHeight: "20px", color: "#d6d6d6", margin: 0 }}>{"{{ summary }}"}</Text>
        </Column>
      </Row>
    </>
  )
}

function Findings() {
  return (
    <>
      {"{% for section in sections %}"}
      <table width="100%" cellPadding="0" cellSpacing="0" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th
              scope="col"
              align="left"
              style={{ fontSize: 16, lineHeight: "22px", paddingBottom: 8, fontWeight: 600 }}
            >
              {"{% if section.error %}"}
              <ReportIcon type="error" />
              {"{% else %}"}
              <ReportIcon type="warning" />
              {"{% endif %}"}
              <span>{"{{ section.name }}"}</span>
            </th>
            <th scope="col" align="right" style={{ ...small, fontSize: 12, paddingBottom: 8, fontWeight: 500 }}>
              Affected
            </th>
          </tr>
        </thead>
        <tbody>
          {"{% for row in section.rows %}"}
          <tr>
            <th
              scope="row"
              align="left"
              style={{ ...cell, paddingRight: 12, paddingBottom: "{{ row.bottom }}", fontWeight: 500 }}
            >
              {"{{ row.title }}"}
              {"{% if row.source != blank %}"}
              <div style={{ fontWeight: 400, color: muted, fontSize: 12, lineHeight: "17px", paddingTop: 2 }}>
                {"{{ row.source }}"}
              </div>
              {"{% endif %}"}
            </th>
            <td
              align="right"
              style={{ ...cell, paddingBottom: "{{ row.bottom }}", fontWeight: 600, whiteSpace: "nowrap" }}
            >
              {"{{ row.affected }}"}
            </td>
          </tr>
          {"{% endfor %}"}
        </tbody>
      </table>
      {"{% if section.more != blank %}"}
      <Text style={{ ...small, borderTop: rule, paddingTop: 9 }}>{"{{ section.more }}"}</Text>
      {"{% endif %}"}
      {"{% unless forloop.last %}"}
      <div className="space" style={{ marginTop: 23 }} />
      {"{% endunless %}"}
      {"{% endfor %}"}
      {"{% if hint != blank %}"}
      <Row className="space" style={{ marginTop: 23 }}>
        <Column style={{ backgroundColor: "#f6f6f6", borderRadius: 9, padding: 12 }}>
          <Text style={{ ...small, color: ink, fontWeight: 600, lineHeight: "18px" }}>{"{{ hintHeading }}"}</Text>
          <Text style={{ ...small, color: "#303030", marginTop: 6 }}>{"{{ hint }}"}</Text>
        </Column>
      </Row>
      {"{% endif %}"}
      <Row className="space" style={{ marginTop: 23 }}>
        <Column>
          <Button
            className="action"
            href="{{ reviewLink }}"
            style={{
              display: "inline-block",
              textAlign: "center",
              backgroundColor: "#151515",
              color: "#ffffff",
              fontWeight: 600,
              fontSize: 14,
              lineHeight: "20px",
              borderRadius: 9,
              padding: "11px 18px"
            }}
          >
            <span style={{ lineHeight: "20px" }}>{"{{ action }}"}</span>
          </Button>
        </Column>
      </Row>
    </>
  )
}

function ReportFooter() {
  return (
    <Row>
      <Column
        className="footer"
        style={{
          backgroundColor: "#fafafa",
          borderTop: "1px solid #e7e7e7",
          borderRadius: "0 0 18px 18px",
          padding: "16px 30px 20px"
        }}
      >
        <div className="delivery" style={{ color: "#303030", fontSize: 13, lineHeight: "20px" }}>
          <div style={{ float: "left", padding: "2px 0", fontWeight: 600 }}>
            <span style={{ display: "inline-block", width: 25 }}>
              <ReportIcon type="email" />
            </span>
            {"{{ schedule }}"}
          </div>
          <Link
            className="preferences"
            href="{{ manageLink }}"
            style={{
              display: "inline-block",
              float: "right",
              padding: "2px 0",
              color: "#303030",
              textDecoration: "underline",
              textUnderlineOffset: 3,
              fontWeight: 500
            }}
          >
            {"{{ manageLabel }}"}
          </Link>
          <Text style={{ ...small, clear: "both", paddingTop: 1, paddingLeft: 25 }}>{"{{ explanation }}"}</Text>
        </div>
      </Column>
    </Row>
  )
}

function StructuredDataEmail() {
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>{responsive}</style>
      </Head>
      <Preview>{"{{ preview }}"}</Preview>
      <Body
        style={{ backgroundColor: "#f5f5f5", color: ink, fontFamily: "Inter, Arial, Helvetica, sans-serif", margin: 0 }}
      >
        <Row>
          <Column className="outer" style={{ padding: "28px 40px" }}>
            <Container style={{ maxWidth: 600, width: "100%" }}>
              <ReportHeader />
              <Row>
                <Column className="details" style={{ backgroundColor: "#ffffff", padding: "23px 30px 26px" }}>
                  <Findings />
                </Column>
              </Row>
              <ReportFooter />
            </Container>
            <Text
              style={{ textAlign: "center", color: muted, fontSize: 12, lineHeight: "18px", margin: "32px 0 12px" }}
            >
              {"© {{ year }} Better Apps"}
            </Text>
          </Column>
        </Row>
      </Body>
    </Html>
  )
}

const id = "virtual:structured-data-email"
export const structuredDataEmail: Plugin = {
  name: "structured-data-email",
  resolveId(source) {
    return source === id ? "\0" + id : null
  },
  async load(source) {
    if (source !== "\0" + id) {
      return null
    }
    const html = await render(<StructuredDataEmail />)
    return "export default " + JSON.stringify(html)
  }
}
