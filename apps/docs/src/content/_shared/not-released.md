> [!NOTE]
> The `@push-based` packages are not on npm yet, so this command fails today. Until
> the first release you can try this setup in the repository, where
> [`apps/examples/{{app}}`](../../../../examples/{{app}}) is an app that has it:
>
> ```bash
> git clone https://github.com/push-based/ngstream.git
> cd ngstream
> pnpm install
> pnpm nx {{task}} example-{{app}}
> ```
