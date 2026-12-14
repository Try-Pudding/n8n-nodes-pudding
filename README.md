# Pudding for n8n

Use [Pudding](https://trypudding.co.uk) in [n8n](https://n8n.io): keep contacts, companies and deals in step, search UK companies, check email addresses and run research tools. Start a workflow when something happens in Pudding.

## Install

Version 0.1.0 is not on npm yet. Once it is: in n8n, open **Settings**, then **Community nodes**, and install `@trypudding/n8n-nodes-pudding`. More in [n8n's guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Connect

1. In Pudding, open **Settings**, then **API & MCP**, and create a key. Give it only the access your workflows need.
2. In n8n, add a **Pudding API** credential and paste the key.

## Pudding

| Resource | Operations |
| --- | --- |
| Contact, company | Create or update (by email or domain), get, get many, update, delete |
| Deal | Create, get, get many, update, delete |
| Call | Log, or update one logged before |
| List | Get many, add contacts |
| Email | Verify, find person, find company |
| UK company | Search, get, unlock |
| Research tool | Run (and wait for the results), get results |

**Get** and **Get many** return the ten most useful fields. Switch off *Simplify* for the whole record.

**Get many** takes *Created After* and *Updated After*, so a workflow on a schedule can fetch only what is new.

Operations that cost credits say so. If n8n repeats a tool run within one execution, Pudding returns the job it already started and charges once.

The node also works as a tool of an n8n AI agent.

## Pudding Trigger

Choose one or more events, such as *A contact was added*, *A deal was won* or *A job finished*. Activating the workflow subscribes it and deactivating it unsubscribes it. Pudding signs every call, and the node refuses any it can't verify.

Pudding must be able to reach your n8n at an `https://` address.

## Develop

```bash
npm ci
npm run dev    # n8n with this node, reloading as you edit
npm run lint
npm run build && node --test test/nodes.test.js
```

The operations are a table in [`nodes/Pudding/operations.ts`](nodes/Pudding/operations.ts); most new ones need only a row there.

To release, raise the version and push a tag such as `0.1.0` to the public repository. The GitHub Action publishes it to npm.

## Help

[API guide](https://app.trypudding.co.uk/docs/api) · support@trypudding.co.uk

[MIT](LICENSE)
