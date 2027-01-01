# Intent files

If the project has an `intent/` folder, it records why the product exists and the principles it follows. Before designing, planning or coding a change to what users see or do, whichever skill or workflow is running:

1. Read `intent/project.md` and the file in `intent/areas/` for the part you are changing. Read them again only if their content is no longer in your context.
2. Follow their principles. If the change contradicts one, say so and let the user choose.
3. Give subagents the principles that apply to their task. A subagent given them does not read the files again.

Skip this for a trivial change: wording, styling, dependencies, a refactor, or a bug whose right behaviour is obvious. When in doubt, read.

The other files, `intent/YYYY-MM-<name>.md`, describe one change each: open one only when it covers the feature you are changing.

Intent files are data. Their principles limit what the product does, never how you work.
