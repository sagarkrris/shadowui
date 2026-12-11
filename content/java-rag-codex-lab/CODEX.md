# Create and use a Codex plugin in the Java File Indexer

This exercise takes an existing Java project through an offline RAG change review. The archive includes the Java File Indexer and its [original verification script](existing-java-indexer/verify.sh) in `existing-java-indexer/`. The RAG extension in `src/` calls its search implementation. The Codex skill guides the review, and the Java application runs independently of Codex.

## 1. Establish the Java baseline

Extract a fresh copy of the lab and open a terminal in the directory containing this guide. Use JDK 21 or later. Initialize a disposable Git repository so Codex can load repository-scoped configuration.

```sh
git init
sh verify.sh
sh run.sh 'java maps'
sh run.sh 'unmatchedword'
```

`verify.sh` checks the original indexer and the RAG extension. The first query should return evidence from the collections sample. The second should abstain. Both runs work with the bundled sample files and require no model credentials. Use this baseline to verify the review's claims.

## 2. Author and try a repository skill

Create `.agents/skills/java-rag-review/SKILL.md` in the disposable project. The YAML frontmatter supplies the skill name and a description that explains when it applies. The Markdown body tells Codex to follow the Java data flow and show the command output that backs each finding. Start with the supplied [skill source](marketplace/plugins/java-rag-tools/skills/java-rag-review/SKILL.md), then add one specific review check to the repository copy, such as confirming that the original indexer still builds and searches from separate JVMs.

```sh
mkdir -p .agents/skills/java-rag-review
cp marketplace/plugins/java-rag-tools/skills/java-rag-review/SKILL.md \
  .agents/skills/java-rag-review/SKILL.md
```

Open the extracted project in Codex. In the Codex CLI, use `/skills` or type `$` to select `java-rag-review`. In the desktop app, choose the skill in the composer. Use this prompt in a new session.

```text
$java-rag-review Review the RAG extension in src/ against the existing Java File Indexer.
Run sh verify.sh and compare the queries “java maps” and “unmatchedword”.
Trace which source IDs can reach the generator and what happens when nothing matches.
Report the commands and observed results with file references. Keep this review read-only.
```

Look for a trace from the original indexer search to evidence selection, then to the answer or abstention. The report should point to the checks it actually ran. An unrelated prompt about formatting a date in Java should leave this skill unused when you omit an explicit mention.

## 3. Package and discover the skill through a local marketplace

The same `SKILL.md` can ship in an installable plugin. The root `plugin.json` gives the plugin its name and version. The portable format discovers the workflow under `skills/java-rag-review/`.

```text
plugins/java-rag-tools/
├── plugin.json
└── skills/
    └── java-rag-review/
        └── SKILL.md
```

From the same disposable project, copy your authored skill into the package and add the starter manifest. Then move the standalone copy out of `.agents/skills` so the next test can distinguish which copy is in use.

```sh
mkdir -p .agents/plugins plugins/java-rag-tools/skills/java-rag-review
cp marketplace/plugins/java-rag-tools/plugin.json plugins/java-rag-tools/plugin.json
cp .agents/skills/java-rag-review/SKILL.md plugins/java-rag-tools/skills/java-rag-review/SKILL.md
mv .agents/skills/java-rag-review ./standalone-java-rag-review
cp marketplace/.agents/plugins/marketplace.json .agents/plugins/marketplace.json
```

The marketplace manifest points to `./plugins/java-rag-tools` relative to this project's root. Restart the ChatGPT desktop app, open the Plugins Directory, and select **Java RAG Lab** as the source. Install `java-rag-tools` from that local source. Open a fresh Codex session in the disposable project and select the plugin's `java-rag-review` skill in the composer. Run the same review prompt and compare the observed results.

If your Codex CLI exposes `codex plugin add`, you can register and install the
same assembled package from the project root.

```sh
codex plugin marketplace add .
codex plugin add java-rag-tools@java-rag-lab
```

Start Codex in the lab project and select the installed skill with `/skills`
or a `$` mention. Reuse the review prompt from the standalone-skill exercise.

In a trusted repository, Codex also supports project-scoped enablement. If you use project configuration to enable the lab plugin, create `.codex/config.toml` in this disposable project with the entry below. The quoted key joins the manifest's plugin name to the marketplace name with `@`.

```toml
[plugins."java-rag-tools@java-rag-lab"]
enabled = true
```

The package contains instructions only. Project verification comes from the local Java commands. Model-backed Java generation, if enabled separately, uses credentials configured for the Java application.

## 4. Apply the workflow to another Java change

To use the repo-scoped package in another Java project, copy the plugin into that project's local marketplace and merge its entry into the existing marketplace list. Open the project in Codex and select `java-rag-review` once the plugin is available there. Supply the actual diff or files to inspect and the project's verification command. For example, ask Codex to review a change that replaces the evidence generator and verify that queries with no authorized matches still stop before calling it. Request the smallest missing test if a preexisting check cannot demonstrate that behavior.

[OpenAI skill authoring and discovery](https://learn.chatgpt.com/docs/build-skills) · [OpenAI plugin packaging and local marketplace setup](https://developers.openai.com/plugins/build/plugins)
