-- Tucker Console Multiplayer Games Database Schema
-- Create players table
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  total_wins INTEGER DEFAULT 0,
  total_games INTEGER DEFAULT 0,
  rating INTEGER DEFAULT 1000,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create games table for game sessions
CREATE TABLE IF NOT EXISTS game_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_type TEXT NOT NULL CHECK (game_type IN ('8ball', 'bowling', 'darts', 'word_hunt', 'cup_pong', 'sea_battle')),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'completed', 'abandoned')),
  player1_id UUID REFERENCES players(id) ON DELETE SET NULL,
  player2_id UUID REFERENCES players(id) ON DELETE SET NULL,
  current_turn UUID,
  game_state JSONB DEFAULT '{}',
  winner_id UUID REFERENCES players(id) ON DELETE SET NULL,
  share_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Create game moves table for turn tracking
CREATE TABLE IF NOT EXISTS game_moves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  move_data JSONB NOT NULL,
  move_number INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create leaderboard table
CREATE TABLE IF NOT EXISTS leaderboard (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game_type TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(player_id, game_type)
);

-- Create invitations table for game sharing
CREATE TABLE IF NOT EXISTS game_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  inviter_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  invitee_email TEXT,
  invitee_phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '7 days'
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_game_sessions_share_code ON game_sessions(share_code);
CREATE INDEX IF NOT EXISTS idx_game_sessions_status ON game_sessions(status);
CREATE INDEX IF NOT EXISTS idx_game_sessions_players ON game_sessions(player1_id, player2_id);
CREATE INDEX IF NOT EXISTS idx_game_moves_session ON game_moves(session_id);
CREATE INDEX IF NOT EXISTS idx_leaderboard_game_type ON leaderboard(game_type);
CREATE INDEX IF NOT EXISTS idx_players_user_id ON players(user_id);

-- Enable Row Level Security
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE leaderboard ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_invitations ENABLE ROW LEVEL SECURITY;

-- RLS Policies for players
CREATE POLICY "Players are viewable by everyone" ON players FOR SELECT USING (true);
CREATE POLICY "Users can insert their own player profile" ON players FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own player profile" ON players FOR UPDATE USING (auth.uid() = user_id);

-- RLS Policies for game_sessions (allow public access for sharing)
CREATE POLICY "Game sessions viewable by everyone" ON game_sessions FOR SELECT USING (true);
CREATE POLICY "Authenticated users can create games" ON game_sessions FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Players can update their games" ON game_sessions FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM players 
    WHERE players.id IN (game_sessions.player1_id, game_sessions.player2_id) 
    AND players.user_id = auth.uid()
  )
);

-- RLS Policies for game_moves
CREATE POLICY "Game moves viewable by everyone" ON game_moves FOR SELECT USING (true);
CREATE POLICY "Players can insert moves in their games" ON game_moves FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM players WHERE players.id = game_moves.player_id AND players.user_id = auth.uid()
  )
);

-- RLS Policies for leaderboard
CREATE POLICY "Leaderboard viewable by everyone" ON leaderboard FOR SELECT USING (true);
CREATE POLICY "System can manage leaderboard" ON leaderboard FOR ALL USING (true);

-- RLS Policies for game_invitations
CREATE POLICY "Invitations viewable by participants" ON game_invitations FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM players WHERE players.id = game_invitations.inviter_id AND players.user_id = auth.uid()
  ) OR invitee_email = auth.email()
);
CREATE POLICY "Users can create invitations" ON game_invitations FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM players WHERE players.id = game_invitations.inviter_id AND players.user_id = auth.uid()
  )
);

-- Function to generate unique share codes
CREATE OR REPLACE FUNCTION generate_share_code()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result TEXT := '';
  i INTEGER;
BEGIN
  FOR i IN 1..6 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::INTEGER, 1);
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;

-- Function to auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers for updated_at
DROP TRIGGER IF EXISTS update_players_updated_at ON players;
CREATE TRIGGER update_players_updated_at
  BEFORE UPDATE ON players
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_game_sessions_updated_at ON game_sessions;
CREATE TRIGGER update_game_sessions_updated_at
  BEFORE UPDATE ON game_sessions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
