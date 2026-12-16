{
  description = "COACH — Standalone agentic career operating engine";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs { inherit system; };
    in
    {
      packages.${system}.default = pkgs.buildNpmPackage {
        pname = "coach";
        version = "0.1.0";
        src = ./.;
        npmDepsHash = "sha256-U1hVFenTkFIcg6Pscu7dWnKKI58kVZ0+ULpZFzvqgJE=";
        dontNpmBuild = true;
        nativeBuildInputs = [ pkgs.makeWrapper ];

        installPhase = ''
          runHook preInstall
          mkdir -p $out/lib/coach $out/bin $out/share/coach
          cp -r bin src skills package.json node_modules $out/lib/coach/
          cp -r skills/* $out/share/coach/
          chmod +x $out/lib/coach/bin/coach.mjs $out/lib/coach/bin/coach-browser
          makeWrapper ${pkgs.nodejs}/bin/node $out/bin/coach \
            --add-flags "$out/lib/coach/bin/coach.mjs"
          ln -s $out/lib/coach/bin/coach-browser $out/bin/coach-browser
          runHook postInstall
        '';
      };
    };
}
