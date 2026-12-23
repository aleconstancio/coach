{
  description = "COACH — Standalone agentic career operating engine";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs { inherit system; };
      chromiumPath = pkgs.lib.makeBinPath [ pkgs.chromium ];
    in
    {
      packages.${system}.default = pkgs.buildNpmPackage {
        pname = "coach";
        version = "0.1.0";
        src = ./.;
        npmDepsHash = "sha256-7PWil+MLMld1cpH+bzw1FptRBbjmj2nGqw+gio+Q9vA=";
        dontNpmBuild = true;
        nativeBuildInputs = [ pkgs.makeWrapper ];

        installPhase = ''
          runHook preInstall
          mkdir -p $out/lib/coach $out/bin $out/share/coach
          cp -r bin src skills package.json node_modules $out/lib/coach/
          cp -r skills/* $out/share/coach/
          chmod +x $out/lib/coach/bin/coach.mjs $out/lib/coach/bin/coach-browser
          makeWrapper ${pkgs.nodejs}/bin/node $out/bin/coach \
            --add-flags "$out/lib/coach/bin/coach.mjs" \
            --prefix PATH : ${chromiumPath}
          makeWrapper ${pkgs.bash}/bin/bash $out/bin/coach-browser \
            --add-flags "$out/lib/coach/bin/coach-browser" \
            --prefix PATH : ${chromiumPath}
          runHook postInstall
        '';
      };

      devShells.${system}.default = pkgs.mkShell {
        packages = [
          pkgs.nodejs_22
          pkgs.just
          pkgs.chromium
          pkgs.git
          pkgs.bash
        ];
      };
    };
}
