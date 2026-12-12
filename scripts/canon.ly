\version "2.24.4"
% Public domain Canon in D, piano variations arranged for ScoreFlow
#(set-global-staff-size 19.5)
\paper {
  #(set-paper-size "a4")
  paper-height = 263\mm
  page-count = #4
  indent = 0
  left-margin = 16\mm right-margin = 14\mm
  top-margin = 11\mm bottom-margin = 13\mm
  print-page-number = ##f
  score-system-spacing.basic-distance = #15
  markup-system-spacing.minimum-distance = #12
  system-system-spacing.minimum-distance = #15
  oddFooterMarkup = \markup \fill-line { \fontsize #-1 \fromproperty #'page:page-number-string }
  bookTitleMarkup = \markup \column {
    \fill-line { \fontsize #7 \bold "Canon in D" }
    \vspace #0.45
    \fill-line { \fontsize #1 \italic "Piano Solo" }
    \vspace #0.8
    \fill-line { \null \fontsize #1 "Johann Pachelbel" }
  }
}
\header { tagline = ##f }
global = { \key d \major \numericTimeSignature \time 4/4 }
one = \relative c'' {
  fis4\p( e8 d e4 cis | d8 e fis a g4 fis) |
  b,8( d g fis e d cis b | a8 b cis d e4 a,) | \break
  d8( fis a fis cis e a e | b8 d fis d a d fis a |
  g8 b d b fis a d a | g fis e d cis e a g) | \break
  fis8( d16 e fis8 d e cis16 d e8 cis |
  d b16 cis d8 fis a4 fis) |
  g8( b d16 cis b a fis8 a d16 cis b a |
  g8 fis16 e d8 b cis4 a) | \break
  a'4\<( fis8 d e4 a | fis8 d cis b a4 d8 fis\! |
  b4\mf a8 g fis a fis d | e16 fis g a b8 g a4 a,) | \pageBreak
}
two = \relative c'' {
  fis8\mp( a16 b a8 fis e a16 b a8 e | d fis16 g fis8 d a' fis16 e d8 fis |
  b d16 e d8 b a d16 e d8 a | g b16 a g8 e a8 g16 fis e8 cis) | \break
  d16( cis d fis a fis d a e' d e a cis a e cis |
  d cis d fis b fis d b d fis a fis d a d fis |
  g fis g b d b g d fis e fis a d a fis d |
  g fis e d cis d e fis a8 g e cis) | \break
  <fis a>4(\f <d fis> <e a>8 <fis b> <e a> <cis e> |
  <b d>4 <d fis>8 <e g> <fis a>4 <a, d> |
  <b g'>8 <d b'> <g d'> <d b'> <fis a> <a d> <fis a> <d fis> |
  <e g>4 <d fis>8 <b e> <cis e>2) | \break
  d8\>( fis16 e d8 fis e cis16 d e8 a |
  b8 fis16 g fis8 d fis a16 g fis8 d |
  g b d g, fis a d fis, | g b16 a g8 e a2\!) | \pageBreak
}
low = \relative c {
  d8( a' d fis a, e' a e | b fis' b fis fis, cis' fis cis |
  g d' g d d, a' d a | g d' g d a e' a e) |
}
bass = \fixed c {
  d8 a d' a a, e a e | b, fis b fis fis, cis fis cis |
  g, d g d d a d' a | g, d g d a, e a e |
}
high = \relative c'' {
  \global \tempo "Andante" 4 = 80
  \one \two
  \one
  <d fis>4\mp( a'8 d <cis, e>4 a'8 cis | <b, d>4 fis'8 b <a, d>4 fis'8 a |
  <b, g'>4 g'8 b <a, fis'>4 fis'8 a | <b, g'>4 e8 g <cis, e>4 a) | \break
  fis'16( e d e fis a fis d a' g fis g a cis a e |
  b' a fis a b d b fis a fis e fis a d a fis |
  g fis d fis g b g d fis e d e fis a fis d |
  e fis g a b a g fis e d cis b a8 cis) | \break
  d8\p( fis a fis e4 cis | d8 fis b a fis2 |
  g4 fis8 e fis4 d | b8 d g fis e4 cis) | \break
  <d fis>2\>( <cis e> | <b d> <a d> |
  <b g'> <a fis'> | <b e>4 <cis e> <a d fis>2\!\pp) \bar "|."
}
\score {
  \new PianoStaff <<
    \new Staff { \high }
    \new Staff { \clef bass \global \repeat unfold 15 \bass
      \fixed c { d8 a d' a a, e a e | b, fis b fis fis, cis fis cis |
      g, d g d d a d' a | g, d a, e <d, d>2 } }
  >>
  \layout { \context { \PianoStaff \override StaffGrouper.staff-staff-spacing.basic-distance = #12 } }
}
