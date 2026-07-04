# proofguard hero GIF — render with charmbracelet/vhs:
#   vhs examples/demo/secret-block.tape   → examples/demo/secret-block.gif
#
# vhs is the only thing needed to render (a maintainer step; not a repo dependency).
# The tape drives the runnable demo in secret-block.sh so the GIF and the script
# never drift.

Output examples/demo/secret-block.gif

Set Shell bash
Set FontSize 18
Set Width 1200
Set Height 700
Set Padding 20
Set Theme "Dracula"

Type "bash examples/demo/secret-block.sh"
Sleep 500ms
Enter
Sleep 6s
