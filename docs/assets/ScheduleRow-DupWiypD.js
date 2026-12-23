import{c as s}from"./index-CwHhearY.js";import{j as e}from"./react-C58kSzQO.js";import{bE as c,aA as i,c as u,b_ as m,y as x,c3 as d,x as _}from"./AppShell-CN3ef7th.js";/**
 * @license lucide-react v0.460.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const y=s("Pause",[["rect",{x:"14",y:"4",width:"4",height:"16",rx:"1",key:"zuxfzm"}],["rect",{x:"6",y:"4",width:"4",height:"16",rx:"1",key:"1okwgv"}]]);/**
 * @license lucide-react v0.460.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const f=s("Play",[["polygon",{points:"6 3 20 12 6 21 6 3",key:"1oa8hb"}]]);function p(a){return a.status==="paused"?"Paused":a.status==="ended"||!a.nextRunOn?"Ended":`Next ${c(a.nextRunOn,i())}`}function j({schedule:a,accountName:t,onOpen:o}){const n=a.kind==="income"?"income":"expense",r=u(`schedule:${a.id}`);return e.jsxs("button",{type:"button",ref:r,className:`account-row${a.status!=="active"?" is-muted":""}`,onClick:o,"data-testid":"schedule-row",children:[e.jsx("span",{className:`tx-row__icon tx-row__icon--${n}`,children:e.jsx(m,{size:20,"aria-hidden":"true"})}),e.jsxs("span",{className:"account-row__text",children:[e.jsx("span",{className:"account-row__name",children:a.name}),e.jsxs("span",{className:"account-row__meta",children:[p(a)," · ",t]})]}),e.jsxs("span",{className:"tx-row__end",children:[e.jsxs("span",{className:`account-row__balance amount--${n}`,children:[a.kind==="income"?"+":"−",x(a.amountMinor,a.currency)]}),e.jsx("span",{className:"account-row__meta",children:d[a.frequency].toLowerCase()})]}),e.jsx(_,{size:18,"aria-hidden":"true",className:"account-row__chevron"})]})}export{f as P,j as S,y as a,p as s};
