// Questions for the timed MCQ quiz (quiz.html). The answer key is NOT here: it lives in
// Firestore (quiz_keys/{id}), set from quiz-admin.html, so nobody can read it from this file.
export const QUIZ = {
  id: "agentic-ai-2026",
  title: "Agentic AI for developers",
  sections: [
    { id: "A", title: "Agent files and workspace" },
    { id: "B", title: "Planning and design" },
    { id: "C", title: "Shipping and automation" },
    { id: "D", title: "Prompt engineering and where to invest time" },
  ],
  questions: [
    // Section A
    { s: "A", q: "What is the main purpose of an AGENTS.md (or CLAUDE.md) file in a repository?", o: [
      "It lists the team members and their roles",
      "It gives AI coding agents project context: setup steps, conventions and how to run tests",
      "It stores the API keys the agent needs",
      "It replaces the README for end users"] },
    { s: "A", q: "Where should AGENTS.md normally live so that coding agents find it?", o: [
      "In the repository root, with optional extra files in sub-folders",
      "In a private folder on one developer’s laptop",
      "Inside the build output folder",
      "In the production server’s configuration folder"] },
    { s: "A", q: "Which line belongs in a rules file for an AI agent?", o: [
      "“Make the app better.”",
      "“DB_PASSWORD=admin123”",
      "“Use TypeScript strict mode, never edit files in /generated, and run npm test before finishing.”",
      "“Remember everything we discussed yesterday.”"] },
    { s: "A", q: "Why keep agent rules in a file instead of typing them into each prompt?", o: [
      "Rules in a file make the model run faster",
      "Agents ignore anything written in chat",
      "A rules file is only needed for large teams",
      "The same rules apply to every task and every teammate, and changes are reviewed in version control"] },
    { s: "A", q: "What is a constitution file for an AI agent?", o: [
      "A legal contract between the company and the AI vendor",
      "A short set of non-negotiable principles, such as security, testing and code quality, that every plan and change must follow",
      "The list of the project’s package dependencies",
      "A log of every command the agent has run"] },
    { s: "A", q: "An agent’s plan breaks a principle in the constitution file. What should happen?", o: [
      "The plan wins, because it is newer",
      "The agent skips that principle for this task only, without telling anyone",
      "The plan is changed to follow the constitution, or the team deliberately updates the principle",
      "The constitution file is deleted to avoid conflicts"] },
    { s: "A", q: "Why should the workspace be set up properly before an agent builds features?", o: [
      "A clear structure, a working build, tests and rules leave the agent less to guess, so it makes fewer mistakes",
      "Agents cannot open an empty folder",
      "A bigger repository gives the agent more code to copy from",
      "It only matters for frontend projects"] },
    { s: "A", q: "Which of these does NOT belong in a well-prepared workspace for agentic coding?", o: [
      "One command that builds the project and one that runs the tests",
      "Linter and formatter configuration",
      "An AGENTS.md or rules file",
      "Production secrets committed to the repository so the agent can use them"] },
    // Section B
    { s: "B", q: "What is the correct order of the TDD cycle?", o: [
      "Green → Red → Refactor",
      "Refactor → Red → Green",
      "Red → Green → Refactor",
      "Code → Deploy → Test"] },
    { s: "B", q: "In TDD, what happens in the “Red” step?", o: [
      "You write a test for the behaviour you want, and it fails because the code doesn’t exist yet",
      "You fix a bug reported in production",
      "You delete tests that keep failing",
      "You mark the build as blocked for review"] },
    { s: "B", q: "Why does TDD work well with AI coding agents?", o: [
      "Tests make the AI write less code",
      "Agents cannot write code without existing tests",
      "Tests replace code review completely",
      "Tests give the agent a clear, checkable definition of “done” and catch its mistakes automatically"] },
    { s: "B", q: "What does a use case describe?", o: [
      "The database tables and their columns",
      "How an actor (a user or another system) interacts with the system to reach a goal, step by step",
      "The server hardware the app will run on",
      "The colours and fonts of the user interface"] },
    { s: "B", q: "In a “Reset password” use case, which of these is an alternate (exception) flow?", o: [
      "The user opens the login page",
      "The user clicks “Forgot password”",
      "The reset link has expired, so the system asks the user to request a new one",
      "The user logs in with the new password"] },
    { s: "B", q: "What does PRD stand for?", o: [
      "Product Requirements Document",
      "Project Release Date",
      "Production-Ready Deployment",
      "Primary Repository Directory"] },
    { s: "B", q: "Which content belongs in a PRD?", o: [
      "The exact function and variable names",
      "The server’s error logs",
      "The git commit history",
      "The problem, the target users, the goals, the required features and how success is measured"] },
    { s: "B", q: "What is the best way to use a PRD with an AI agent?", o: [
      "Skip it, because agents already know what users want",
      "Give it to the agent as the source of truth and ask for a plan that maps each requirement to tasks and tests",
      "Let the agent write the PRD and ship the code without review",
      "Share it with the agent only after the code is finished"] },
    // Section C
    { s: "C", q: "In blue-green deployment, what are “blue” and “green”?", o: [
      "Two identical production environments: one serves live traffic, the other holds the new version",
      "Two git branches, one for features and one for fixes",
      "The development and testing environments",
      "Two teams that review each other’s code"] },
    { s: "C", q: "Traffic has switched from blue to green and a serious bug appears. What is the fastest fix?", o: [
      "Write a hotfix and deploy it to green",
      "Restore the database from last night’s backup",
      "Switch traffic back to blue, which still runs the previous version",
      "Take the whole site down until the bug is fixed"] },
    { s: "C", q: "What does Dependabot do?", o: [
      "Writes new features from issue descriptions",
      "Opens pull requests to update outdated or vulnerable dependencies",
      "Deploys the app to production",
      "Formats code to match the style guide"] },
    { s: "C", q: "Where do you configure Dependabot version updates in a GitHub repository?", o: [
      "package-lock.json",
      ".env",
      "AGENTS.md",
      ".github/dependabot.yml"] },
    { s: "C", q: "Where are GitHub Actions workflows stored?", o: [
      "In the .vscode folder",
      "Only in GitHub’s web settings, never in the repository",
      "As YAML files in the .github/workflows/ folder",
      "Inside the Dockerfile"] },
    { s: "C", q: "Which trigger runs a GitHub Actions workflow when a pull request is opened or updated?", o: [
      "on: schedule",
      "on: workflow_dispatch",
      "on: pull_request",
      "on: issues"] },
    { s: "C", q: "Which statement best describes CI and CD?", o: [
      "CI automatically builds and tests every change; CD automatically releases tested changes to an environment",
      "CI is code review; CD is code documentation",
      "CI runs once a month; CD runs once a year",
      "CI and CD are two names for the same manual checklist"] },
    { s: "C", q: "Why does CI/CD matter even more when AI agents write code?", o: [
      "AI-written code never needs testing",
      "CI/CD makes the agent’s prompts shorter",
      "CI/CD replaces the need for a PRD",
      "Agents produce many changes quickly, and automated builds and tests stop broken code before it reaches users"] },
    // Section D
    { s: "D", q: "Which prompt is most likely to produce correct code on the first try?", o: [
      "“Make login.”",
      "“Build a really good, secure login system, fast.”",
      "“Add email and password login to our Express + PostgreSQL API. Hash passwords with bcrypt, return a JWT that expires in 1 hour, and return 401 for wrong passwords. Propose a plan before writing code.”",
      "“Do whatever you think is best for login.”"] },
    { s: "D", q: "Which structure makes a strong prompt for a coding task?", o: [
      "Context → goal → requirements → constraints → ask for a plan first",
      "The goal only, in as few words as possible",
      "A long list of things the AI should never do",
      "The same prompt repeated until the answer looks right"] },
    { s: "D", q: "Why ask the AI for 2–3 options before it writes code?", o: [
      "It makes the AI’s answer longer",
      "You can compare trade-offs and make the decision yourself, so mistakes are caught at the plan stage",
      "The AI refuses to write code without options",
      "Options remove the need for testing"] },
    { s: "D", q: "The agent’s code is wrong. What is the best next step?", o: [
      "Paste the same prompt again in a new chat",
      "Accept it and fix it after release",
      "Stop using AI for this project",
      "Say exactly what is wrong, add the missing context or the error message, and ask it to fix that part"] },
    { s: "D", q: "Where should a developer invest most of their time when working with AI agents?", o: [
      "Typing boilerplate code by hand",
      "Clear requirements, planning, and reviewing and testing the output",
      "Trying every new AI tool released each week",
      "Memorising language syntax"] },
    { s: "D", q: "Which one-time investment pays back on every future AI task?", o: [
      "Setting up the workspace: an AGENTS.md or rules file, tests and CI",
      "Keeping one very long chat open for the whole project",
      "Writing prompts in capital letters",
      "Buying a faster laptop"] },
  ],
};

export const LETTERS = ["A", "B", "C", "D"];

// Score bands, as a share of the total (27/30 = 90%, 21/30 = 70%, 15/30 = 50%).
export function band(score, total) {
  const p = total ? score / total : 0;
  if (p >= 0.9) return "Excellent";
  if (p >= 0.7) return "Good";
  if (p >= 0.5) return "Needs review";
  return "Revisit the session";
}

// Counts correct answers. answers and key are maps like { q1: "B", ... }.
export function scoreOf(answers, key) {
  let n = 0;
  for (let i = 1; i <= QUIZ.questions.length; i++) {
    const q = `q${i}`;
    if (answers?.[q] && answers[q] === key?.[q]) n++;
  }
  return n;
}
